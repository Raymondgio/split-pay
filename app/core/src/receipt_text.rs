//! Turn the text of a receipt (from on-device OCR) into a `Receipt`.
//!
//! Rules, not AI: keywords for service, tax, discount, rounding and totals
//! (Indonesian and English), and a few item line shapes:
//!   "Es Teh Manis        12.000"
//!   "2 Es Teh            24.000"
//!   "2 x 12.000          24.000"  (name on the line above)
//!   "Es Teh  3  12.000   36.000"
//!   "+ Extra keju         5.000"  (added to the item above)
//! Lines it cannot place are returned in `unclear` for the person to check.

use crate::receipt::{parse_amount, Receipt, ReceiptItem, MAX_ITEMS};
use serde::Serialize;

pub const MAX_TEXT: usize = 20_000;
const MAX_LINES: usize = 400;

#[derive(Serialize, Debug, PartialEq)]
pub struct Parsed {
    pub receipt: Receipt,
    /// Lines in the item part that looked like items but could not be read.
    pub unclear: Vec<String>,
    /// A SUBTOTAL printed on the receipt, if any (to compare with the items).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub printed_subtotal: Option<i64>,
    /// True when no TOTAL line was found and the total was computed.
    pub total_guessed: bool,
}

#[derive(Clone, Copy, PartialEq, Debug)]
enum Kind {
    Subtotal,
    Total,
    Service,
    Tax,
    Discount,
    Rounding,
    Payment,
    Skip,
}

/// Words are compared in upper case, without punctuation.
fn words(label: &str) -> Vec<String> {
    label
        .to_uppercase()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|w| !w.is_empty())
        .map(String::from)
        .collect()
}

fn kind_of(label: &str) -> Option<Kind> {
    let w = words(label);
    let has = |k: &str| w.iter().any(|x| x == k);
    let joined = w.join(" ");
    let starts = |k: &str| joined.starts_with(k);
    if has("TUNAI") || has("CASH") || has("KEMBALI") || has("KEMBALIAN") || has("CHANGE") || has("DEBIT")
        || has("KREDIT") || has("CREDIT") || has("QRIS") || has("OVO") || has("GOPAY") || has("DANA")
        || has("SHOPEEPAY") || has("BAYAR") || has("DIBAYAR") || has("PAYMENT") || has("CARD") || has("EDC")
    {
        return Some(Kind::Payment);
    }
    if starts("SUBTOTAL") || starts("SUB TOTAL") || starts("SUB TTL") {
        return Some(Kind::Subtotal);
    }
    if has("PEMBULATAN") || has("ROUNDING") {
        return Some(Kind::Rounding);
    }
    if has("DISKON") || has("DISC") || has("DISCOUNT") || has("PROMO") || has("VOUCHER") || has("POTONGAN") {
        return Some(Kind::Discount);
    }
    if has("SERVICE") || has("SERVIS") || has("SVC") || has("SC") || joined.contains("SERVICE CHARGE") {
        return Some(Kind::Service);
    }
    if has("PB1") || has("PBJT") || has("PAJAK") || has("PPN") || has("TAX") || has("VAT") {
        return Some(Kind::Tax);
    }
    if has("QTY") || has("ITEM") || has("ITEMS") {
        // "TOTAL ITEM 5", "TOTAL QTY 7": counts, not money.
        return Some(Kind::Skip);
    }
    if has("TOTAL") || has("TTL") || joined.contains("GRAND TOTAL") || has("JUMLAH") || has("TAGIHAN") {
        return Some(Kind::Total);
    }
    None
}

/// OCR often reads 0 as O and 1 as l or I inside numbers.
fn fix_digits(tok: &str) -> String {
    let digitish = tok.chars().filter(|c| c.is_ascii_digit()).count();
    if digitish == 0 {
        return tok.to_string();
    }
    tok.chars()
        .map(|c| match c {
            'O' | 'o' => '0',
            'l' | 'I' => '1',
            _ => c,
        })
        .collect()
}

/// A money token: digits with optional . or , separators, maybe "Rp" in front.
fn money(tok: &str, decimals: u32) -> Option<i64> {
    let t = tok.trim_start_matches(['R', 'r']).trim_start_matches(['P', 'p']).trim_start_matches(['(', '-']);
    let t = t.trim_end_matches([')', '-']);
    let t = fix_digits(t);
    if t.is_empty() || !t.chars().all(|c| c.is_ascii_digit() || c == '.' || c == ',') || !t.chars().next()?.is_ascii_digit() {
        return None;
    }
    // A bare small number ("2", "10") is a quantity or a count, not money,
    // unless it has a separator ("2.000") or at least 3 digits ("500").
    let digits = t.chars().filter(|c| c.is_ascii_digit()).count();
    if !t.contains(['.', ',']) && digits < 3 {
        return None;
    }
    parse_amount(&t, decimals).ok()
}

fn small_int(tok: &str) -> Option<i64> {
    let t = tok.trim_end_matches(['x', 'X']);
    let t = fix_digits(t);
    if !t.is_empty() && t.len() <= 3 && t.chars().all(|c| c.is_ascii_digit()) {
        t.parse().ok().filter(|n| *n >= 1)
    } else {
        None
    }
}

/// Split one line into (label words, trailing money amounts, leading qty, "n x price" pair).
struct Line {
    label: String,
    amounts: Vec<i64>,
    qty: Option<i64>,
    times: Option<(i64, i64)>,
    negative: bool,
}

fn read_line(raw: &str, decimals: u32) -> Line {
    let toks: Vec<&str> = raw.split_whitespace().collect();
    let mut end = toks.len();
    let mut amounts = Vec::new();
    let mut negative = false;
    // Trailing money tokens (at most 3: qty-price-amount style uses 2).
    while end > 0 && amounts.len() < 3 {
        let t = toks[end - 1];
        if t.trim_end_matches(['.', ':']).eq_ignore_ascii_case("rp") || t == "@" || t == ":" || t == "=" {
            end -= 1;
            continue;
        }
        match money(t, decimals) {
            Some(v) => {
                if t.starts_with('-') || t.starts_with('(') || t.ends_with('-') {
                    negative = true;
                }
                amounts.insert(0, v);
                end -= 1;
            }
            None => break,
        }
    }
    let mut rest: Vec<&str> = toks[..end].to_vec();
    // "2 x 12.000" / "2x 12.000" / "2 @ 12.000" just before the amounts.
    let mut times = None;
    if let Some(p) = rest.iter().rposition(|t| t.eq_ignore_ascii_case("x") || *t == "@") {
        if p > 0 {
            if let (Some(q), Some(unit)) = (small_int(rest[p - 1]), amounts.first().copied()) {
                if p + 1 == rest.len() {
                    times = Some((q, unit));
                    rest.truncate(p - 1);
                }
            }
        }
    }
    if times.is_none() {
        if let Some(last) = rest.last() {
            let l = last.to_lowercase();
            if l.ends_with('x') && small_int(&l).is_some() {
                if let Some(unit) = amounts.first().copied() {
                    times = Some((small_int(&l).unwrap(), unit));
                    rest.pop();
                }
            }
        }
    }
    // Leading quantity: "2 Es Teh ...".
    let mut qty = None;
    if rest.len() >= 2 {
        if let Some(q) = small_int(rest[0]) {
            qty = Some(q);
            rest.remove(0);
        }
    }
    // Quantity just before a unit price: "Es Teh 3 12.000 36.000".
    if qty.is_none() && amounts.len() >= 2 && rest.len() >= 2 {
        if let Some(q) = small_int(rest[rest.len() - 1]) {
            qty = Some(q);
            rest.pop();
        }
    }
    let label = rest.join(" ").trim_start_matches('+').trim().to_string();
    Line { label, amounts, qty, times, negative }
}

pub fn parse_text(text: &str, decimals: u32) -> Result<Parsed, String> {
    if text.len() > MAX_TEXT {
        return Err("The receipt text is too long.".into());
    }
    let mut items: Vec<ReceiptItem> = Vec::new();
    let mut unclear = Vec::new();
    let (mut service, mut tax, mut discount, mut rounding) = (0i64, 0i64, 0i64, 0i64);
    let mut tax_label = String::new();
    let mut total: Option<i64> = None;
    let mut printed_subtotal = None;
    let mut in_items = true; // until the first subtotal/total/charge line
    let mut after_total = false;
    let mut pending_name: Option<String> = None;

    for raw in text.lines().take(MAX_LINES) {
        let raw = raw.trim();
        if raw.is_empty() || raw.chars().all(|c| !c.is_alphanumeric()) {
            continue;
        }
        let line = read_line(raw, decimals);
        let amount = line.amounts.last().copied();
        let mut kind = kind_of(&line.label);
        // "Paket Promo Ayam 35.000" is an item; a discount line starts with the
        // keyword or shows a minus amount.
        if kind == Some(Kind::Discount) && !line.negative && kind_of(words(&line.label).first().map(String::as_str).unwrap_or("")) != Some(Kind::Discount) {
            kind = None;
        }

        if let Some(k) = kind {
            pending_name = None;
            match (k, amount) {
                (Kind::Payment, _) => after_total = total.is_some() || after_total,
                (Kind::Skip, _) => {}
                (_, None) => {}
                (Kind::Subtotal, Some(v)) => {
                    printed_subtotal = Some(v);
                    in_items = false;
                }
                (Kind::Total, Some(v)) if !after_total => {
                    total = Some(v);
                    in_items = false;
                }
                (Kind::Total, Some(_)) => {}
                (Kind::Service, Some(v)) if !after_total => {
                    service = service.saturating_add(v);
                    in_items = false;
                }
                (Kind::Tax, Some(v)) if !after_total => {
                    tax = tax.saturating_add(v);
                    if tax_label.is_empty() {
                        tax_label = line.label.chars().take(30).collect();
                    }
                    in_items = false;
                }
                (Kind::Discount, Some(v)) if !after_total => discount = discount.saturating_add(v),
                (Kind::Rounding, Some(v)) if !after_total => rounding = rounding.saturating_add(if line.negative { -v } else { v }),
                _ => {}
            }
            continue;
        }
        if !in_items {
            continue;
        }

        let is_modifier = raw.starts_with('+');
        match amount {
            None => {
                // A name alone: its price may come on the next line.
                if is_modifier {
                    if let Some(last) = items.last_mut() {
                        last.name = format!("{} {}", last.name, line.label).chars().take(60).collect();
                    }
                } else if !line.label.is_empty() {
                    pending_name = Some(line.label.clone());
                }
            }
            Some(v) => {
                if is_modifier {
                    if let Some(last) = items.last_mut() {
                        last.amount = last.amount.saturating_add(v);
                        last.name = format!("{} {}", last.name, line.label).chars().take(60).collect();
                        continue;
                    }
                }
                let mut name = line.label.clone();
                if name.chars().filter(|c| c.is_alphabetic()).count() < 2 {
                    match pending_name.take() {
                        Some(n) => name = n,
                        None => {
                            unclear.push(raw.chars().take(80).collect());
                            continue;
                        }
                    }
                } else {
                    pending_name = None;
                }
                let (qty, amt) = match (line.times, line.qty) {
                    (Some((q, unit)), _) if line.amounts.len() == 1 => (q, q.saturating_mul(unit)),
                    (Some((q, _)), _) => (q, v),
                    (None, Some(q)) => (q, v),
                    (None, None) => (1, v),
                };
                if items.len() >= MAX_ITEMS {
                    return Err(format!("A receipt can have at most {MAX_ITEMS} items."));
                }
                items.push(ReceiptItem {
                    id: format!("i{}", items.len() + 1),
                    name: name.chars().take(60).collect(),
                    qty,
                    amount: amt,
                    who: vec![],
                });
            }
        }
    }

    let subtotal = items.iter().fold(0i64, |a, i| a.saturating_add(i.amount));
    let expected = subtotal.saturating_add(service).saturating_add(tax).saturating_sub(discount).saturating_add(rounding);
    let total_guessed = total.is_none();
    Ok(Parsed {
        receipt: Receipt { items, service, tax, discount, rounding, total: total.unwrap_or(expected.max(0)), tax_label },
        unclear,
        printed_subtotal,
        total_guessed,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::receipt::check;

    fn names(p: &Parsed) -> Vec<(&str, i64, i64)> {
        p.receipt.items.iter().map(|i| (i.name.as_str(), i.qty, i.amount)).collect()
    }

    #[test]
    fn restaurant_with_service_and_pb1() {
        let t = "RESTORAN CONTOH\nJl. Contoh No. 1, Jakarta\nMeja 12   Kasir: A\n10/12/2026 19:30\n\
                 --------------------------------\n\
                 1 Nasi Goreng Kampung   45.000\n\
                 1 Ayam Bakar Madu       58.000\n\
                 1 Mie Goreng Seafood    52.000\n\
                 3 Es Teh Manis          36.000\n\
                 1 Kerupuk                8.000\n\
                 --------------------------------\n\
                 Subtotal               199.000\n\
                 Service 5%               9.950\n\
                 PB1 10%                 20.895\n\
                 TOTAL                  229.845\n\
                 TUNAI                  250.000\n\
                 KEMBALI                 20.155\n\
                 Terima kasih";
        let p = parse_text(t, 0).unwrap();
        assert_eq!(
            names(&p),
            vec![
                ("Nasi Goreng Kampung", 1, 45_000),
                ("Ayam Bakar Madu", 1, 58_000),
                ("Mie Goreng Seafood", 1, 52_000),
                ("Es Teh Manis", 3, 36_000),
                ("Kerupuk", 1, 8_000)
            ]
        );
        assert_eq!((p.receipt.service, p.receipt.tax, p.receipt.total), (9_950, 20_895, 229_845));
        assert_eq!(p.receipt.tax_label, "PB1 10%");
        assert_eq!(p.printed_subtotal, Some(199_000));
        assert!(!p.total_guessed && p.unclear.is_empty());
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    #[test]
    fn name_then_qty_times_price_line() {
        let t = "KOPI CONTOH\nKopi Susu Gula Aren\n  2 x 25.000        50.000\nCroissant\n  1 x 32.000   32.000\n\
                 + Extra butter     5.000\nSUB TOTAL 87.000\nDISKON MEMBER  -8.700\nPPN 11%   8.613\nGRAND TOTAL  86.913\nQRIS 86.913";
        let p = parse_text(t, 0).unwrap();
        assert_eq!(names(&p), vec![("Kopi Susu Gula Aren", 2, 50_000), ("Croissant Extra butter", 1, 37_000)]);
        assert_eq!((p.receipt.discount, p.receipt.tax, p.receipt.total), (8_700, 8_613, 86_913));
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    #[test]
    fn qty_unit_amount_columns_and_rounding() {
        let t = "Es Teh   3   12.000   36.000\nSate Ayam  2  30.000  60.000\nTotal Item 5\nSubtotal 96.000\n\
                 Pajak Resto 10% 9.600\nPembulatan -600\nTotal 105.000";
        let p = parse_text(t, 0).unwrap();
        assert_eq!(names(&p), vec![("Es Teh", 3, 36_000), ("Sate Ayam", 2, 60_000)]);
        assert_eq!(p.receipt.rounding, -600);
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    #[test]
    fn ocr_letter_mistakes_in_numbers() {
        let t = "Nasi Uduk  2O.OOO\nTeh Botol   l0.000\nTOTAL 3O.OOO";
        let p = parse_text(t, 0).unwrap();
        assert_eq!(names(&p), vec![("Nasi Uduk", 1, 20_000), ("Teh Botol", 1, 10_000)]);
        assert_eq!(p.receipt.total, 30_000);
    }

    #[test]
    fn unclear_lines_and_missing_total() {
        let t = "Bakso Urat 25.000\n#4 . 8.000\nEs Jeruk 10.000";
        let p = parse_text(t, 0).unwrap();
        assert_eq!(names(&p), vec![("Bakso Urat", 1, 25_000), ("Es Jeruk", 1, 10_000)]);
        assert_eq!(p.unclear, vec!["#4 . 8.000".to_string()]);
        assert!(p.total_guessed);
        assert_eq!(p.receipt.total, 35_000);
    }

    #[test]
    fn rp_prefix_and_cents_currency() {
        let t = "Burger Rp 45.000\nFries Rp. 20.000\nPaket Promo Ayam 35.000\nTotal Rp 100.000";
        let p = parse_text(t, 0).unwrap();
        assert_eq!(names(&p), vec![("Burger", 1, 45_000), ("Fries", 1, 20_000), ("Paket Promo Ayam", 1, 35_000)]);
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
        let t = "Latte 4.50\nBagel 3.25\nTax 0.62\nTotal 8.37";
        let p = parse_text(t, 2).unwrap();
        assert_eq!(names(&p), vec![("Latte", 1, 450), ("Bagel", 1, 325)]);
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    #[test]
    fn odd_input_never_panics() {
        for t in ["x", "x x x 1.000", "2 x", "@ 5.000", "+ 5.000", "Rp", "999 x 999.999.999.999.999 1", "TOTAL", "-", "1 1 1 1 1",
                  "Teh 99999999999999999999", "ÄÖÜ 1.000\nÀ 2.000", "\u{0} 1.000", "Pembulatan -999.999.999.999.999\nTotal 1.000"] {
            let p = parse_text(t, 0).unwrap();
            let _ = check(&p.receipt);
        }
        let big: String = (0..150).map(|_| "Mahal 999 x 999.999.999.999.999\n").collect();
        let p = parse_text(&big, 0).unwrap();
        assert!(check(&p.receipt).is_err());
    }

    #[test]
    fn limits() {
        assert!(parse_text(&"a".repeat(MAX_TEXT + 1), 0).is_err());
        let many: String = (0..MAX_ITEMS + 5).map(|i| format!("Item{i} 1.000\n")).collect();
        assert!(parse_text(&many, 0).is_err());
        let p = parse_text("", 0).unwrap();
        assert!(p.receipt.items.is_empty());
    }
}
