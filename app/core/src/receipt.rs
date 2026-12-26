//! Split a receipt by item.
//!
//! Each item is shared equally by the people ticked on it. Service charge,
//! tax, discount and rounding are then spread in proportion to what each
//! person had, so the shares always add up to the receipt total exactly.
//! All amounts are whole smallest units (rupiah, cents). No floating point.

use crate::Amt;
use serde::{Deserialize, Serialize};

/// Most items one receipt may hold (keeps the Firestore document small).
pub const MAX_ITEMS: usize = 200;

fn one() -> i64 {
    1
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct ReceiptItem {
    pub id: String,
    #[serde(default)]
    pub name: String,
    /// How many were ordered (shown only; `amount` is what counts).
    #[serde(default = "one")]
    pub qty: i64,
    /// Line amount (quantity already multiplied in).
    pub amount: i64,
    /// People who share this item, equally.
    #[serde(default)]
    pub who: Vec<String>,
}

/// The one receipt shape every reader (on-device OCR, a cloud model later)
/// must produce, and what is saved on the expense.
#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Receipt {
    pub items: Vec<ReceiptItem>,
    #[serde(default)]
    pub service: i64,
    #[serde(default)]
    pub tax: i64,
    #[serde(default)]
    pub discount: i64,
    /// Rounding line on the bill; may be negative.
    #[serde(default)]
    pub rounding: i64,
    pub total: i64,
    /// e.g. "PB1 10%" as printed.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub tax_label: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Check {
    pub subtotal: i64,
    /// subtotal + service + tax - discount + rounding
    pub expected_total: i64,
    /// total - expected_total; 0 means the receipt adds up.
    pub diff: i64,
    /// Item ids nobody is ticked on.
    pub unassigned: Vec<String>,
}

const CAP: i64 = 1_000_000_000_000_000;
const MAX_WHO: usize = 50;

fn validate(r: &Receipt) -> Result<(), String> {
    if r.items.is_empty() {
        return Err("Add at least one item.".into());
    }
    if r.items.len() > MAX_ITEMS {
        return Err(format!("A receipt can have at most {MAX_ITEMS} items."));
    }
    if r.items.iter().any(|i| i.who.len() > MAX_WHO) {
        return Err(format!("An item can have at most {MAX_WHO} people."));
    }
    if r.items.iter().any(|i| i.amount < 0) || r.service < 0 || r.tax < 0 || r.discount < 0 || r.total < 0 {
        return Err("Values cannot be negative.".into());
    }
    // Guard against overflow in later sums: 1e15 is the Firestore rules' cap too.
    let too_big = |v: i64| v.unsigned_abs() > CAP as u64;
    if r.items.iter().any(|i| too_big(i.amount))
        || [r.service, r.tax, r.discount, r.rounding, r.total].into_iter().any(too_big)
    {
        return Err("Amount is too large.".into());
    }
    Ok(())
}

/// Does the receipt add up, and who is missing?
pub fn check(r: &Receipt) -> Result<Check, String> {
    validate(r)?;
    let subtotal: i64 = r
        .items
        .iter()
        .try_fold(0i64, |acc, i| acc.checked_add(i.amount))
        .ok_or_else(|| "Amount is too large.".to_string())?;
    let expected_total = subtotal
        .checked_add(r.service)
        .and_then(|v| v.checked_add(r.tax))
        .and_then(|v| v.checked_sub(r.discount))
        .and_then(|v| v.checked_add(r.rounding))
        .ok_or_else(|| "Amount is too large.".to_string())?;
    let diff = r.total.checked_sub(expected_total).ok_or_else(|| "Amount is too large.".to_string())?;
    Ok(Check {
        subtotal,
        expected_total,
        diff,
        unassigned: r.items.iter().filter(|i| i.who.is_empty()).map(|i| i.id.clone()).collect(),
    })
}

/// Spread `extra` (may be negative) over `bases` in proportion, largest
/// remainder first (ties: earlier person). Sum of result == extra.
fn spread(extra: i64, bases: &[i64]) -> Vec<i64> {
    let total: i128 = bases.iter().map(|b| *b as i128).sum();
    if total == 0 {
        return vec![0; bases.len()];
    }
    let mag = extra.unsigned_abs() as i128;
    let mut out: Vec<i128> = bases.iter().map(|b| mag * (*b as i128) / total).collect();
    let mut order: Vec<usize> = (0..bases.len()).collect();
    let rem = |i: usize| mag * (bases[i] as i128) % total;
    order.sort_by(|a, b| rem(*b).cmp(&rem(*a)).then(a.cmp(b)));
    let mut left = mag - out.iter().sum::<i128>();
    for i in order {
        if left == 0 {
            break;
        }
        out[i] += 1;
        left -= 1;
    }
    let sign = if extra < 0 { -1 } else { 1 };
    out.into_iter().map(|v| sign * v as i64).collect()
}

/// Each person's share of the receipt total. People appear in the order
/// they are first ticked. Only non-zero shares are returned.
pub fn split(r: &Receipt) -> Result<Vec<Amt>, String> {
    use std::collections::{HashMap, HashSet};
    let c = check(r)?;
    if c.diff != 0 {
        return Err(format!("diff:{}", c.diff));
    }
    if let Some(id) = c.unassigned.first() {
        return Err(format!("unassigned:{id}"));
    }
    if r.total <= 0 {
        return Err("Enter an amount first.".into());
    }
    if c.subtotal <= 0 {
        return Err("Items must add up to more than zero.".into());
    }

    // 1. Items: equal parts among the ticked people.
    let mut ids: Vec<String> = Vec::new();
    let mut index: HashMap<String, usize> = HashMap::new();
    let mut base: Vec<i64> = Vec::new();
    for item in &r.items {
        let mut seen: HashSet<&str> = HashSet::new();
        let mut who: Vec<&str> = Vec::new();
        for w in &item.who {
            if seen.insert(w.as_str()) {
                who.push(w.as_str());
            }
        }
        let n = who.len() as i64;
        let each = item.amount / n;
        let mut left = item.amount - each * n;
        for w in who {
            let idx = match index.get(w) {
                Some(&i) => i,
                None => {
                    let i = ids.len();
                    ids.push(w.to_string());
                    index.insert(w.to_string(), i);
                    base.push(0);
                    i
                }
            };
            base[idx] = base[idx].checked_add(each).ok_or_else(|| "Amount is too large.".to_string())?;
            if left > 0 {
                base[idx] = base[idx].checked_add(1).ok_or_else(|| "Amount is too large.".to_string())?;
                left -= 1;
            }
        }
    }

    // 2. Service, tax, discount and rounding: in proportion to each base.
    let extra = r.total.checked_sub(c.subtotal).ok_or_else(|| "Amount is too large.".to_string())?;
    let add = spread(extra, &base);
    let mut out = Vec::new();
    for (id, (b, a)) in ids.into_iter().zip(base.iter().zip(add)) {
        let amount = b.checked_add(a).ok_or_else(|| "Amount is too large.".to_string())?;
        if amount != 0 {
            out.push(Amt { id, amount });
        }
    }
    Ok(out)
}

/// Read a typed or printed amount into smallest units.
/// "Rp 45.000" -> 45000 (decimals 0); "45.000,00" -> 45000; "1,250.50" -> 125050 (decimals 2).
/// A separator followed by exactly 3 digits is a thousands separator; 1–2
/// digits after the last separator are the decimal part.
pub fn parse_amount(text: &str, decimals: u32) -> Result<i64, String> {
    if decimals > 4 {
        return Err("Unknown currency.".into());
    }
    let s: String = text.chars().filter(|c| c.is_ascii_digit() || *c == '.' || *c == ',').collect();
    if s.is_empty() || !s.chars().any(|c| c.is_ascii_digit()) {
        return Err("Not an amount.".into());
    }
    if text.contains('-') {
        return Err("Values cannot be negative.".into());
    }
    let (int_part, frac_part) = match s.rfind(['.', ',']) {
        Some(p) if (1..=2).contains(&(s.len() - p - 1)) => (&s[..p], &s[p + 1..]),
        _ => (s.as_str(), ""),
    };
    let digits: String = int_part.chars().filter(|c| c.is_ascii_digit()).collect();
    if digits.len() > 15 {
        return Err("Amount is too large.".into());
    }
    let whole: i64 = if digits.is_empty() { 0 } else { digits.parse().map_err(|_| "Not an amount.")? };
    let scale = 10i64.checked_pow(decimals).ok_or_else(|| "Amount is too large.".to_string())?;
    // Fraction: pad/cut to `decimals` digits, round half up on the first cut digit.
    let mut frac: Vec<i64> = frac_part.chars().map(|c| c as i64 - '0' as i64).collect();
    let round_up = frac.len() > decimals as usize && frac[decimals as usize] >= 5;
    frac.resize(decimals as usize, 0);
    let f = frac.iter().fold(0i64, |acc, d| acc * 10 + d);
    let val = whole
        .checked_mul(scale)
        .and_then(|v| v.checked_add(f))
        .and_then(|v| v.checked_add(i64::from(round_up)))
        .ok_or_else(|| "Amount is too large.".to_string())?;
    if val > CAP {
        return Err("Amount is too large.".into());
    }
    Ok(val)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn item(id: &str, amount: i64, who: &[&str]) -> ReceiptItem {
        ReceiptItem { id: id.into(), name: id.into(), qty: 1, amount, who: who.iter().map(|s| s.to_string()).collect() }
    }
    fn amts(v: &[(&str, i64)]) -> Vec<Amt> {
        v.iter().map(|(id, amount)| Amt { id: id.to_string(), amount: *amount }).collect()
    }
    /// The mockup's restaurant bill: service 5%, PB1 10% on (subtotal + service).
    fn bill() -> Receipt {
        Receipt {
            items: vec![
                item("nasi", 45_000, &["ray"]),
                item("ayam", 58_000, &["juju"]),
                item("mie", 52_000, &["nico"]),
                item("teh", 36_000, &["ray", "juju", "nico"]),
                item("kerupuk", 8_000, &["ray", "juju", "nico"]),
            ],
            service: 9_950,
            tax: 20_895,
            discount: 0,
            rounding: 0,
            total: 229_845,
            tax_label: String::new(),
        }
    }

    #[test]
    fn check_adds_up() {
        let c = check(&bill()).unwrap();
        assert_eq!(c, Check { subtotal: 199_000, expected_total: 229_845, diff: 0, unassigned: vec![] });
    }

    #[test]
    fn check_reports_diff_and_unassigned() {
        let mut r = bill();
        r.total = 230_000;
        r.items[1].who.clear();
        let c = check(&r).unwrap();
        assert_eq!(c.diff, 155);
        assert_eq!(c.unassigned, vec!["ayam".to_string()]);
    }

    #[test]
    fn split_matches_mockup_and_sums_to_total() {
        let s = split(&bill()).unwrap();
        assert_eq!(s, amts(&[("ray", 68_916), ("juju", 83_930), ("nico", 76_999)]));
        assert_eq!(s.iter().map(|a| a.amount).sum::<i64>(), 229_845);
    }

    #[test]
    fn split_refuses_when_not_adding_up_or_unassigned() {
        let mut r = bill();
        r.total += 1;
        assert_eq!(split(&r).unwrap_err(), "diff:1");
        let mut r = bill();
        r.items[2].who.clear();
        assert_eq!(split(&r).unwrap_err(), "unassigned:mie");
    }

    #[test]
    fn discount_and_negative_rounding_reduce_shares() {
        let r = Receipt {
            items: vec![item("a", 60_000, &["x"]), item("b", 40_000, &["y"])],
            service: 0,
            tax: 0,
            discount: 10_000,
            rounding: -1,
            total: 89_999,
            tax_label: String::new(),
        };
        let s = split(&r).unwrap();
        assert_eq!(s.iter().map(|a| a.amount).sum::<i64>(), 89_999);
        // 60/40 of -10,001: -6,000.6 and -4,000.4 -> x gets the extra unit.
        assert_eq!(s, amts(&[("x", 53_999), ("y", 36_000)]));
    }

    #[test]
    fn uneven_item_and_duplicate_names() {
        let r = Receipt {
            items: vec![item("a", 10, &["p", "q", "r", "p"])],
            service: 0,
            tax: 0,
            discount: 0,
            rounding: 0,
            total: 10,
            tax_label: String::new(),
        };
        assert_eq!(split(&r).unwrap(), amts(&[("p", 4), ("q", 3), ("r", 3)]));
    }

    #[test]
    fn free_item_person_pays_nothing_extra() {
        let r = Receipt {
            items: vec![item("a", 50_000, &["x"]), item("free", 0, &["y"])],
            service: 5_000,
            tax: 0,
            discount: 0,
            rounding: 0,
            total: 55_000,
            tax_label: String::new(),
        };
        assert_eq!(split(&r).unwrap(), amts(&[("x", 55_000)]));
    }

    #[test]
    fn rejects_bad_input() {
        let mut r = bill();
        r.items[0].amount = -1;
        assert!(check(&r).is_err());
        let r = Receipt { items: vec![], service: 0, tax: 0, discount: 0, rounding: 0, total: 0, tax_label: String::new() };
        assert!(check(&r).is_err());
        let mut r = bill();
        r.items = (0..=MAX_ITEMS).map(|i| item(&i.to_string(), 1, &["x"])).collect();
        assert!(check(&r).is_err());
        let mut r = bill();
        r.tax = i64::MAX;
        assert!(check(&r).is_err());
    }

    #[test]
    fn parses_amounts() {
        assert_eq!(parse_amount("Rp 45.000", 0), Ok(45_000));
        assert_eq!(parse_amount("45,000", 0), Ok(45_000));
        assert_eq!(parse_amount("1.250.000", 0), Ok(1_250_000));
        assert_eq!(parse_amount("45.000,00", 0), Ok(45_000));
        assert_eq!(parse_amount("12000", 0), Ok(12_000));
        assert_eq!(parse_amount("1,250.50", 2), Ok(125_050));
        assert_eq!(parse_amount("12.5", 2), Ok(1_250));
        assert_eq!(parse_amount("1.234", 2), Ok(123_400));
        assert_eq!(parse_amount("9.99", 0), Ok(10));
        assert!(parse_amount("abc", 0).is_err());
        assert!(parse_amount("-5.000", 0).is_err());
        assert!(parse_amount("9999999999999999", 0).is_err());
        assert!(parse_amount("1", 30).is_err());
        assert!(parse_amount("999999999999999", 4).is_err());
        assert_eq!(parse_amount("999999999999999", 0), Ok(999_999_999_999_999));
        assert_eq!(parse_amount("999999999999999.9", 0), Ok(CAP));
        assert!(parse_amount("99999999999999", 2).is_err());
        assert!(parse_amount("1000000000000000", 0).is_err());
    }

    #[test]
    fn rejects_i64_min_rounding_and_too_many_who() {
        let mut r = bill();
        r.rounding = i64::MIN;
        assert!(check(&r).is_err());
        let mut r2 = bill();
        r2.items[0].who = (0..=MAX_WHO).map(|i| format!("p{i}")).collect();
        assert!(check(&r2).is_err());
    }
}
