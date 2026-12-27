//! Fälligkeiten für die Anzeige: relative Angaben („Morgen, 10:00") und die
//! Zeithorizonte der Datumsansicht. Gegenstück zu
//! `webapp/app/utils/due_view.py`.

use chrono::{Datelike, NaiveDate, NaiveDateTime, NaiveTime, Timelike};
use gtk::glib;
use reinschrift_core::{t, tc};

/// Zeithorizont einer Fälligkeit, in Anzeigereihenfolge.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
pub enum Horizon {
    Overdue,
    Today,
    Tomorrow,
    Week,
    Later,
    Sometime,
    Undated,
}

impl Horizon {
    pub fn of(due: Option<NaiveDateTime>, today: NaiveDate) -> Self {
        let Some(due) = due.map(|d| d.date()) else {
            return Horizon::Undated;
        };
        if due.year() == 9999 {
            return Horizon::Sometime;
        }
        // Rest der laufenden Woche; ISO-Wochen enden am Sonntag.
        let days_left = i64::from(6 - today.weekday().num_days_from_monday());
        match (due - today).num_days() {
            days if days < 0 => Horizon::Overdue,
            0 => Horizon::Today,
            1 => Horizon::Tomorrow,
            days if days <= days_left => Horizon::Week,
            _ => Horizon::Later,
        }
    }

    pub fn label(self) -> String {
        match self {
            Horizon::Overdue => t("Overdue"),
            Horizon::Today => t("Today"),
            Horizon::Tomorrow => t("Tomorrow"),
            Horizon::Week => t("This week"),
            Horizon::Later => t("Later"),
            Horizon::Sometime => t("Sometimes"),
            Horizon::Undated => t("No date"),
        }
    }
}

/// Fälligkeit als Text relativ zu heute; Mitternacht heißt „ohne Uhrzeit".
pub fn due_label(due: NaiveDateTime, today: NaiveDate) -> String {
    let day = match (due.date() - today).num_days() {
        _ if due.year() == 9999 => return t("Sometimes"),
        -1 => t("Yesterday"),
        0 => t("Today"),
        1 => t("Tomorrow"),
        _ => format_day(due.date(), today),
    };
    if due.time() == NaiveTime::MIN {
        day
    } else {
        format!("{day}, {:02}:{:02}", due.hour(), due.minute())
    }
}

/// Wochentag und Datum in der Sprache des Systems; das Jahr nur, wenn es
/// nicht das laufende ist.
fn format_day(day: NaiveDate, today: NaiveDate) -> String {
    let format = if day.year() == today.year() {
        tc("date format", "%a, %b %-d")
    } else {
        tc("date format", "%a, %b %-d, %Y")
    };
    glib::DateTime::from_local(day.year(), day.month() as i32, day.day() as i32, 0, 0, 0.0)
        .and_then(|d| d.format(&format))
        .map(|s| s.to_string())
        .unwrap_or_else(|_| day.to_string())
}

/// Fälligkeit für das Eingabefeld im Bearbeiten-Dialog.
pub fn due_input_text(due: NaiveDateTime) -> String {
    if due.time() == NaiveTime::MIN {
        due.format("%Y-%m-%d").to_string()
    } else {
        due.format("%Y-%m-%d %H:%M").to_string()
    }
}

/// Gegenstück zu `due_input_text`; nimmt auch das Dateiformat mit „T".
pub fn parse_due_input(text: &str) -> Option<NaiveDateTime> {
    let text = text.trim();
    ["%Y-%m-%d %H:%M", "%Y-%m-%dT%H:%M"]
        .iter()
        .find_map(|format| NaiveDateTime::parse_from_str(text, format).ok())
        .or_else(|| {
            let day = NaiveDate::parse_from_str(text, "%Y-%m-%d").ok()?;
            Some(day.and_time(NaiveTime::MIN))
        })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn at(text: &str) -> NaiveDateTime {
        parse_due_input(text).expect("gültiges Datum")
    }

    #[test]
    fn horizons_follow_the_iso_week() {
        // 2026-12-23 ist ein Mittwoch.
        let today = at("2026-12-23").date();
        let of = |text| Horizon::of(Some(at(text)), today);
        assert_eq!(of("2026-12-22 23:59"), Horizon::Overdue);
        assert_eq!(of("2026-12-23 08:00"), Horizon::Today);
        assert_eq!(of("2026-12-24"), Horizon::Tomorrow);
        assert_eq!(of("2026-12-27"), Horizon::Week);
        assert_eq!(of("2026-12-28"), Horizon::Later);
        assert_eq!(of("9999-12-31"), Horizon::Sometime);
        assert_eq!(Horizon::of(None, today), Horizon::Undated);
    }

    #[test]
    fn tomorrow_wins_over_the_week_boundary() {
        // Sonntag: morgen liegt schon in der nächsten Woche.
        let sunday = at("2026-12-27").date();
        assert_eq!(Horizon::of(Some(at("2026-12-28")), sunday), Horizon::Tomorrow);
        assert_eq!(Horizon::of(Some(at("2026-12-29")), sunday), Horizon::Later);
    }

    #[test]
    fn input_text_round_trips() {
        for text in ["2026-12-23", "2026-12-23 09:30"] {
            assert_eq!(due_input_text(at(text)), text);
        }
        assert_eq!(at("2026-12-23T09:30"), at(" 2026-12-23 09:30 "));
        assert_eq!(parse_due_input("morgen"), None);
        assert_eq!(parse_due_input("2026-13-01"), None);
    }
}
