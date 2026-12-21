import moment from 'moment-timezone';
// Registers the French locale. Loading a locale also makes it moment's global default,
// so every format below sets its locale explicitly.
import 'moment/locale/fr';

/** Dates in emails are shown in Eastern time (EST/EDT), whatever the server's time zone. */
export const EMAIL_TIME_ZONE = 'America/Toronto';

/** A date formatted for both languages of an email: "7 décembre 2026" / "December 7, 2026". */
export const formatEmailDates = (date: Date): { dateFR: string; dateEN: string } => {
  const eastern = moment(date).tz(EMAIL_TIME_ZONE);
  return {
    dateFR: eastern.clone().locale('fr').format('LL'),
    dateEN: eastern.clone().locale('en').format('LL'),
  };
};
