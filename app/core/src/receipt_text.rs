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
    /// How many item amounts were repaired so that the items match the printed subtotal.
    pub corrected: usize,
    /// Service and tax were not readable and were worked out from the total and a usual rate (5% / 10%).
    pub derived: bool,
    /// "7 items" printed on the receipt: the number of things ordered, to compare with the quantities found.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub total_qty: Option<i64>,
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
    if starts("SUBTOTA") || starts("SUB TOTA") || starts("SUB TTL") {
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
    if has("PB1") || has("PBT") || has("PBJT") || has("PAJAK") || has("PPN") || has("TAX") || has("VAT") {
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
    if t.ends_with(['.', ',']) {
        return None; // "9,": a cut-off number
    }
    let signed = tok.starts_with(['-', '(']);
    if t == "0" {
        return Some(0); // an item at Rp 0 ("1x @0   0"): checked in the item code
    }
    if !signed && !t.contains(['.', ',']) && digits < 3 {
        return None;
    }
    // A long bare number is a phone number or an id, not a price: "081399408899".
    if !t.contains(['.', ',']) && (digits >= 7 || (digits >= 6 && t.starts_with('0'))) {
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

/// "2x17,500" -> "2x", "17,500"; "0.232x79,900" (a weighed item) -> just "79,900"; ":" and barcodes dropped.
fn tokens(raw: &str) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for t in raw.split_whitespace() {
        let t = if t.len() > 1 { t.trim_start_matches('@') } else { t };
        if let Some(p) = t.find(['x', 'X']) {
            let (q, rest) = (&t[..p], &t[p + 1..]);
            let qty_ok = !q.is_empty() && q.chars().all(|c| c.is_ascii_digit() || c == '.' || c == ',');
            if qty_ok && rest.chars().next().is_some_and(|c| c.is_ascii_digit()) && rest.chars().any(|c| c == '.' || c == ',') {
                if q.contains(['.', ',']) {
                    // Weighed: "0.232x79,900 : 18,537". The amount at the end is the price of the line.
                    out.push(rest.to_string());
                } else {
                    out.push(format!("{q}x"));
                    out.push(rest.to_string());
                }
                continue;
            }
        }
        out.push(t.to_string());
    }
    // A barcode or item code at the start of the line ("965614 2x 17,500 : 35,000") is not a name.
    while out.len() > 1 && out[0].len() >= 6 && out[0].chars().all(|c| c.is_ascii_digit()) {
        out.remove(0);
    }
    out
}

fn read_line(raw: &str, decimals: u32) -> Line {
    let owned = tokens(raw);
    let toks: Vec<&str> = owned.iter().map(String::as_str).collect();
    let mut end = toks.len();
    // Specks of dirt after the price ("23,000 H", "29,000 &") are not part of the line.
    while end >= 3 && toks[end - 1].chars().count() <= 2 && !toks[end - 1].chars().any(|c| c.is_ascii_digit()) && money(toks[end - 2], decimals).is_some() && !toks[end - 1].eq_ignore_ascii_case("rp") && toks[end - 1] != "x" && toks[end - 1] != "@" {
        end -= 1;
    }
    let mut amounts = Vec::new();
    let mut negative = false;
    // Trailing money tokens (at most 3: qty-price-amount style uses 2).
    while end > 0 && amounts.len() < 3 {
        let t = toks[end - 1];
        if t.trim_end_matches(['.', ':']).eq_ignore_ascii_case("rp") || t == "@" || t == ":" || t == "=" {
            end -= 1;
            continue;
        }
        // "Jawa Barat, 40161": a bare number after a comma is a postcode, not a price.
        if end >= 2 && toks[end - 2].ends_with(',') && !t.contains(['.', ',']) {
            break;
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
    let mut total_qty: Option<i64> = None;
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
        // "Promo Combo A +" with no amount is the start of an item name, not a discount line.
        if kind == Some(Kind::Discount) && amount.is_none() {
            kind = None;
        }

        if let Some(k) = kind {
            pending_name = None;
            match (k, amount) {
                (Kind::Payment, _) => after_total = total.is_some() || after_total,
                (Kind::Skip, _) => {
                    let w = words(&line.label);
                    if w.iter().any(|x| x == "ITEMS" || x == "ITEM") && !w.iter().any(|x| x == "QTY") {
                        total_qty = raw.split_whitespace().find_map(small_int).or(total_qty);
                    }
                }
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
                        last.name = format!("{} {}", last.name, line.label).chars().take(100).collect();
                    }
                } else if !line.label.is_empty() {
                    // A combo name can run over several lines: "Promo Combo A +" / "B + C" / "D".
                    let joined = match &pending_name {
                        Some(prev) if prev.contains('+') && prev.split_whitespace().count() < 20 => format!("{prev} {}", line.label),
                        _ => line.label.clone(),
                    };
                    pending_name = Some(joined);
                }
            }
            Some(v) => {
                if is_modifier {
                    if let Some(last) = items.last_mut() {
                        last.amount = last.amount.saturating_add(v);
                        last.name = format!("{} {}", last.name, line.label).chars().take(100).collect();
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
                if decimals == 0 && amt < 100 && !(amt == 0 && (line.times.is_some() || line.qty.is_some())) {
                    unclear.push(raw.chars().take(80).collect()); // no price in rupiah is that small: misread
                    continue;
                }
                if items.len() >= MAX_ITEMS {
                    return Err(format!("A receipt can have at most {MAX_ITEMS} items."));
                }
                items.push(ReceiptItem {
                    id: format!("i{}", items.len() + 1),
                    name: name.chars().take(100).collect(),
                    qty,
                    amount: amt,
                    who: vec![],
                });
            }
        }
    }

    let corrected = if decimals == 0 { printed_subtotal.map_or(0, |ps| fix_with_subtotal(&mut items, ps)) } else { 0 };
    let mut derived = false;
    if let (Some(t), false) = (total, decimals > 0) {
        let base = printed_subtotal.unwrap_or_else(|| items.iter().fold(0i64, |a, i| a.saturating_add(i.amount)));
        if let Some((sv, tx)) = derive_charges(base, t, discount, rounding, service, tax) {
            service = sv;
            tax = tx;
            derived = true;
            if tax_label.is_empty() {
                tax_label = "Tax".into();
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
        corrected,
        derived,
        total_qty,
    })
}

/// When the service and tax lines were not read right, the total still tells what they must add up to.
/// Accept only one pair of usual rates (service 0/5/7/10%, tax 0/10/11% on subtotal plus service) that matches
/// exactly, and only when the read values do not already add up.
fn derive_charges(sub: i64, total: i64, discount: i64, rounding: i64, service: i64, tax: i64) -> Option<(i64, i64)> {
    let rest = total.checked_sub(sub)?.checked_add(discount)?.checked_sub(rounding)?;
    if rest <= 0 || service.saturating_add(tax) == rest {
        return None;
    }
    let pct = |v: i64, r: i64| (v.saturating_mul(r) + 50) / 100;
    let mut found: Vec<(i64, i64)> = Vec::new();
    for sr in [0, 5, 7, 10] {
        let sv = pct(sub, sr);
        for tr in [0, 10, 11] {
            if sr == 0 && tr == 0 {
                continue;
            }
            for base in [sub + sv, sub] {
                let tx = pct(base, tr);
                if sv + tx == rest && !found.contains(&(sv, tx)) {
                    found.push((sv, tx));
                }
            }
        }
    }
    if found.len() == 1 { Some(found[0]) } else { None }
}

/// Digits the reader often gets wrong in a printed price, and what they probably were
/// (dotted or slashed zeros come out as 6, 8, 9 or 3; a 9 can come out as 3).
fn look_alikes(c: char) -> &'static [char] {
    match c {
        '6' | '8' => &['0'],
        '9' => &['0'],
        '3' => &['9', '0'],
        _ => &[],
    }
}

/// All readings of `amount` with up to 6 look-alike digits swapped, with their cost (1 per swap in the last
/// three digits, 3 per swap higher up).
fn variants(amount: i64, high: bool) -> Vec<(i64, usize)> {
    let digits: Vec<char> = amount.to_string().chars().collect();
    let mut out: Vec<(Vec<char>, usize)> = vec![(digits.clone(), 0)];
    for (pos, c) in digits.iter().enumerate().rev().take(6) {
        let alts = look_alikes(*c);
        if alts.is_empty() || (!high && pos + 3 < digits.len()) {
            continue;
        }
        if out.len().saturating_mul(alts.len() + 1) > 243 {
            break;
        }
        let mut more = Vec::new();
        for (d, n) in &out {
            for a in alts {
                let mut d2 = d.clone();
                d2[pos] = *a;
                // A swap in the last three digits (000 read as 006) is likelier than one higher up.
                more.push((d2, n + if pos + 3 >= digits.len() { 1 } else { 3 }));
            }
        }
        out.extend(more);
    }
    let mut res: Vec<(i64, usize)> = out
        .into_iter()
        .filter(|(d, _)| d[0] != '0' || d.len() == 1)
        .filter_map(|(d, n)| d.iter().collect::<String>().parse().ok().map(|v| (v, n)))
        .collect();
    res.sort();
    res.dedup_by_key(|(v, _)| *v); // keeps the fewest swaps for the same value (sorted by value, then swaps)
    res
}

/// The reader can swap look-alike digits (59.000 read as 59.006). When the items do not add up to the
/// SUBTOTAL printed on the receipt, look for the one reading with the fewest swaps that does. Applied only
/// when that answer is unique; returns how many amounts changed.
fn fix_with_subtotal(items: &mut [ReceiptItem], printed: i64) -> usize {
    let n = fix_unique(items, printed);
    if n > 0 {
        return n;
    }
    // No single answer (a 3 could be a 9 in two different items): at least repair the last three digits of the
    // prices (000 read as 006 or 060) when that leaves only a whole number of thousands missing (a mixed-up digit is left for the person).
    let before: i64 = items.iter().fold(0i64, |a, i| a.saturating_add(i.amount));
    let fixed: Vec<i64> = items.iter().map(|i| if i.amount % 1000 == 0 { i.amount } else { variants(i.amount, false).into_iter().max_by_key(|(_, c)| *c).map_or(i.amount, |x| x.0).max(0) }).collect();
    let low: Vec<i64> = items.iter().zip(&fixed).map(|(i, f)| if *f != i.amount && (i.amount - f).abs() < 1000 { *f } else { i.amount }).collect();
    let after: i64 = low.iter().fold(0i64, |a, v| a.saturating_add(*v));
    if (printed - before) % 1000 == 0 || (printed - after) % 1000 != 0 {
        return 0;
    }
    let mut changed = 0;
    for (it, v) in items.iter_mut().zip(low) {
        if it.amount != v {
            it.amount = v;
            changed += 1;
        }
    }
    changed
}

fn fix_unique(items: &mut [ReceiptItem], printed: i64) -> usize {
    use std::collections::HashMap;
    const MAX_DP_STATES: usize = 100_000;
    const MAX_DP_OPS: usize = 500_000;
    let sum: i64 = items.iter().fold(0i64, |a, i| a.saturating_add(i.amount));
    if sum == printed || items.is_empty() || items.len() > 12 {
        return 0;
    }
    // A price that ends in 000 is trusted: prices are mostly round, and the misreads are in the other ones.
    let opts: Vec<Vec<(i64, usize)>> = items.iter().map(|i| if i.amount % 1000 == 0 { vec![(i.amount, 0)] } else { variants(i.amount, true) }).collect();
    // layers[k]: sum after k items -> (fewest swaps, ways with that many, choice index, previous sum)
    let mut layers: Vec<HashMap<i64, (usize, u32, usize, i64)>> = vec![HashMap::from([(0, (0, 1, 0, 0))])];
    let mut ops: usize = 0;
    for o in &opts {
        let mut next: HashMap<i64, (usize, u32, usize, i64)> = HashMap::new();
        for (&sum_before, &(sw, ways, _, _)) in &layers[layers.len() - 1] {
            for (ci, &(v, n)) in o.iter().enumerate() {
                ops = ops.saturating_add(1);
                if ops > MAX_DP_OPS || next.len() > MAX_DP_STATES {
                    return 0;
                }
                let key = sum_before.saturating_add(v);
                let cand = (sw + n, ways, ci, sum_before);
                match next.get_mut(&key) {
                    None => {
                        next.insert(key, cand);
                    }
                    Some(e) if cand.0 < e.0 => *e = cand,
                    Some(e) if cand.0 == e.0 => e.1 = e.1.saturating_add(ways),
                    _ => {}
                }
            }
        }
        layers.push(next);
    }
    let Some(&(_, ways, _, _)) = layers[items.len()].get(&printed) else { return 0 };
    if ways != 1 {
        return 0;
    }
    let mut at = printed;
    let mut changed = 0;
    for k in (0..items.len()).rev() {
        let (_, _, ci, prev) = layers[k + 1][&at];
        let v = opts[k][ci].0;
        if v != items[k].amount {
            items[k].amount = v;
            changed += 1;
        }
        at = prev;
    }
    changed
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
    #[test]
    fn phone_postcode_and_ocr_noise() {
        let text = "Wheels Coffee Roaster\nBandung, Jawa Barat, 40161\nCall : 0812-8005-0728\nTBL C19\nJUANDA 081399408899\n\n1 Onion Rings 19,000\n1 La Carbonara 59,000\n1 Cheesy Mushrooms 29,000\n\nSubtota!   107,000\nService charge  5,350\nPBT   11,235\nTotal   123,585\n";
        let p = parse_text(text, 0).unwrap();
        let names: Vec<_> = p.receipt.items.iter().map(|i| i.name.as_str()).collect();
        assert_eq!(names, ["Onion Rings", "La Carbonara", "Cheesy Mushrooms"]);
        assert_eq!(p.printed_subtotal, Some(107_000));
        assert_eq!((p.receipt.service, p.receipt.tax, p.receipt.total), (5_350, 11_235, 123_585));
        assert!(!p.total_guessed);
    }

    #[test]
    fn repairs_dotted_zero_misreads_with_the_printed_subtotal() {
        let text = "1 Onion Rings 13,060\n1 La Carbonara 59,060\n1 Magic 33,009\n1 Americano 32,000\n1 Potato 39,006\n1 Cappuccino 33,000\n1 Mushrooms 29,000\n\nSubtotal 244,000\nService charge 12,200\nPB1 25,620\nTotal 281,820\n";
        let p = parse_text(text, 0).unwrap();
        let amounts: Vec<i64> = p.receipt.items.iter().map(|i| i.amount).collect();
        // A 3 in "13,060" could be a 9 here or in "33,009": no single answer. The last three digits are still
        // repaired, so the items come within one price of the subtotal and the app flags the rest.
        assert_eq!(amounts, [13_000, 59_000, 33_000, 32_000, 39_000, 33_000, 29_000]);
        assert_eq!(p.corrected, 4);
        let one = parse_text("1 Onion 19,006\n1 Carbonara 59,000\n1 Potato 39,060\nSubtotal 117,000\nTotal 117,000\n", 0).unwrap();
        assert_eq!(one.receipt.items.iter().map(|i| i.amount).collect::<Vec<_>>(), [19_000, 59_000, 39_000]);
        assert_eq!(check(&one.receipt).unwrap().diff, 0);
        // Items that already match are never touched.
        let ok = parse_text("1 Alpha 19,000\n1 Bravo 59,000\nSubtotal 78,000\nTotal 78,000\n", 0).unwrap();
        assert_eq!(ok.corrected, 0);
        // No unique answer, no change.
        let bad = parse_text("1 Alpha 19,000\n1 Bravo 59,000\nSubtotal 99,999\nTotal 99,999\n", 0).unwrap();
        assert_eq!((bad.corrected, bad.receipt.items[0].amount), (0, 19_000));
    }

    #[test]
    fn service_and_tax_worked_out_from_the_total() {
        // 244,000 + 5% service 12,200 + 10% PB1 25,620 = 281,820; both lines unreadable.
        let p = parse_text("1 Alpha 100,000\n1 Bravo 144,000\nSubtotal 244,000\nService charge PENA YA\nPB1 25,02\nTotal 281,820\n", 0).unwrap();
        assert_eq!((p.receipt.service, p.receipt.tax, p.derived), (12_200, 25_620, true));
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
        // Already adding up: left alone.
        let q = parse_text("1 Alpha 100,000\n1 Bravo 144,000\nSubtotal 244,000\nService charge 12,200\nPB1 25,620\nTotal 281,820\n", 0).unwrap();
        assert!(!q.derived);
        // No usual rate fits: left alone.
        let r = parse_text("1 Alpha 100,000\nSubtotal 100,000\nPB1 1\nTotal 123,457\n", 0).unwrap();
        assert_eq!((r.derived, r.receipt.tax), (false, 0));
    }

    #[test]
    fn supermarket_two_line_items_with_barcodes_and_weights() {
        let text = "SALES RECEIPT#: 9919.SI.26.012.054633\nMbr#: 800024000001\n\
GOLD SWAN JELLY HIJAU DAUN 500GR/PCS\n905611                 2x17,500     :     35,000\n\
CEDEA PREMIUM BAKSO KG/KG\n1740            0.232x79,900     :     18,537\n\
TELUR BEBEK ASIN MENTAH PCS/PCS\n01123830101       8 x 4,500   :   36,000\n\
SH GLUTINOUS RICE BALL SESAME 200GR/PCS\n8888003320026     1x34,900   :   34,900\n\
TELUR AYAM NEGRI OMEGA3 KG/KG\n9541         0.930x29,900   :   27,807\n\
SUBTOTAL SALES ................ :   152,244\nRounding :   -44\n=========\nTOTAL SALES .... Rp.   152,200\n#Ln: 5  #Qty: 11.2\nMANDIRI QR Rp.   152,200\nCHANGE ..... Rp. : 0\n";
        let p = parse_text(text, 0).unwrap();
        assert_eq!(names(&p), [("GOLD SWAN JELLY HIJAU DAUN 500GR/PCS", 2, 35_000), ("CEDEA PREMIUM BAKSO KG/KG", 1, 18_537),
            ("TELUR BEBEK ASIN MENTAH PCS/PCS", 8, 36_000), ("SH GLUTINOUS RICE BALL SESAME 200GR/PCS", 1, 34_900), ("TELUR AYAM NEGRI OMEGA3 KG/KG", 1, 27_807)]);
        assert_eq!((p.printed_subtotal, p.receipt.rounding, p.receipt.total), (Some(152_244), -44, 152_200));
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    const PARK: &str = "MR. PARK LIVING PLAZA\n--------------------\nDate        : 12-12-2026 21:00\nTime In     : 12-12-2026 19:08\nServer      : OKTA\nTable       : VIP 7\nPurpose     : DINE IN\nPax         : 6\nCashier     : SRI\n--------------------\n\
Banchan ID\n1x    @0                              0\n\
Promo Combo Samgyeopsal +\nDwaeji Galbi + Sundubu\nJjigae + Gyeran Jjim\n1x    @450.000                  450.000\n\
Rice\n4x    @15.000                    60.000\n\
Jap chae\n1x    @165.000                  165.000\n--------------------\n7 items\n\
        Subtotal :        675.000\n  Service Charge :         47.250\n         PB1 10% :         72.225\n--------------------\n     Grand Total :        794.475\n\n--- NOT PAID ---\n";

    #[test]
    fn korean_bbq_bill_dots_multiline_name_and_zero_item() {
        let p = parse_text(PARK, 0).unwrap();
        assert_eq!(names(&p), [
            ("Banchan ID", 1, 0),
            ("Promo Combo Samgyeopsal + Dwaeji Galbi + Sundubu Jjigae + Gyeran Jjim", 1, 450_000),
            ("Rice", 4, 60_000),
            ("Jap chae", 1, 165_000),
        ]);
        assert_eq!((p.printed_subtotal, p.receipt.service, p.receipt.tax, p.receipt.total), (Some(675_000), 47_250, 72_225, 794_475));
        assert_eq!(p.total_qty, Some(7));
        assert_eq!(p.receipt.items.iter().map(|i| i.qty).sum::<i64>(), 7);
        assert!(p.unclear.is_empty() && !p.derived && p.corrected == 0);
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    #[test]
    fn service_rate_7_percent_and_tax_on_subtotal_plus_service() {
        // Service and PB1 not readable: 675,000 + 7% = 47,250; 10% of 722,250 = 72,225; total 794,475.
        let text = PARK.replace("Service Charge :         47.250", "Service Charge :").replace("PB1 10% :         72.225", "PB1 10% :");
        let p = parse_text(&text, 0).unwrap();
        assert_eq!((p.receipt.service, p.receipt.tax, p.derived), (47_250, 72_225, true));
        assert_eq!(check(&p.receipt).unwrap().diff, 0);
    }

    #[test]
    fn handles_unicode_expanding_chars_and_bounds_dp_work() {
        let p = parse_text("İx\nİxé\n2x12.000\n", 0).unwrap();
        assert!(p.receipt.items.len() <= 1);
        let p2 = parse_text("1.333.333\n1.333.333\n1.333.333\nSubtotal 1.000\n", 0).unwrap();
        assert_eq!(p2.corrected, 0);
    }
}
