// Where the locked IP is and which time zone that means (G-04, F-01 改时区). US states map to one IANA zone each
// (the zone most of the state uses); other countries fall back to their main zone.

const US: Record<string, string> = {
  Alabama: 'America/Chicago', Alaska: 'America/Anchorage', Arizona: 'America/Phoenix', Arkansas: 'America/Chicago',
  California: 'America/Los_Angeles', Colorado: 'America/Denver', Connecticut: 'America/New_York', Delaware: 'America/New_York',
  'District of Columbia': 'America/New_York', Florida: 'America/New_York', Georgia: 'America/New_York', Hawaii: 'Pacific/Honolulu',
  Idaho: 'America/Boise', Illinois: 'America/Chicago', Indiana: 'America/Indiana/Indianapolis', Iowa: 'America/Chicago',
  Kansas: 'America/Chicago', Kentucky: 'America/New_York', Louisiana: 'America/Chicago', Maine: 'America/New_York',
  Maryland: 'America/New_York', Massachusetts: 'America/New_York', Michigan: 'America/Detroit', Minnesota: 'America/Chicago',
  Mississippi: 'America/Chicago', Missouri: 'America/Chicago', Montana: 'America/Denver', Nebraska: 'America/Chicago',
  Nevada: 'America/Los_Angeles', 'New Hampshire': 'America/New_York', 'New Jersey': 'America/New_York', 'New Mexico': 'America/Denver',
  'New York': 'America/New_York', 'North Carolina': 'America/New_York', 'North Dakota': 'America/Chicago', Ohio: 'America/New_York',
  Oklahoma: 'America/Chicago', Oregon: 'America/Los_Angeles', Pennsylvania: 'America/New_York', 'Rhode Island': 'America/New_York',
  'South Carolina': 'America/New_York', 'South Dakota': 'America/Chicago', Tennessee: 'America/Chicago', Texas: 'America/Chicago',
  Utah: 'America/Denver', Vermont: 'America/New_York', Virginia: 'America/New_York', Washington: 'America/Los_Angeles',
  'West Virginia': 'America/New_York', Wisconsin: 'America/Chicago', Wyoming: 'America/Denver',
};
const COUNTRY: Record<string, string> = {
  US: 'America/Los_Angeles', CA: 'America/Toronto', GB: 'Europe/London', JP: 'Asia/Tokyo', SG: 'Asia/Singapore',
  DE: 'Europe/Berlin', FR: 'Europe/Paris', NL: 'Europe/Amsterdam', AU: 'Australia/Sydney', KR: 'Asia/Seoul', HK: 'Asia/Hong_Kong', TW: 'Asia/Taipei',
};
const CITY_ZH: Record<string, string> = {
  'Los Angeles': '洛杉矶', 'New York': '纽约', 'San Francisco': '旧金山', 'San Jose': '圣何塞', Seattle: '西雅图', Chicago: '芝加哥',
  Dallas: '达拉斯', Houston: '休斯顿', Miami: '迈阿密', Atlanta: '亚特兰大', Phoenix: '凤凰城', Denver: '丹佛', Ashburn: '阿什本',
  'Las Vegas': '拉斯维加斯', Portland: '波特兰', Boston: '波士顿', Washington: '华盛顿',
};
const ZONE_ZH: Record<string, string> = {
  'America/Los_Angeles': '洛杉矶', 'America/New_York': '纽约', 'America/Chicago': '芝加哥', 'America/Denver': '丹佛',
  'America/Phoenix': '凤凰城', 'America/Anchorage': '安克雷奇', 'Pacific/Honolulu': '檀香山',
};

export function zoneFor(country: string | null, region: string | null): string | null {
  if (country === 'US' && region && US[region]) return US[region];
  return country ? COUNTRY[country] ?? null : null;
}

/** 「洛杉矶」 for the 改时区 button and dialog; the zone id itself when there is no Chinese name */
export const zoneName = (zone: string): string => ZONE_ZH[zone] ?? zone;
export const cityName = (city: string | null): string | null => (city ? CITY_ZH[city] ?? city : null);

/** UTC offset in minutes of a zone at a moment; null for an unknown zone */
export function offsetMinutes(zone: string, at: number): number | null {
  try {
    const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
      .formatToParts(new Date(at));
    const get = (t: string) => Number(parts.find(p => p.type === t)!.value);
    const local = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'));
    return Math.round((local - Math.floor(at / 60_000) * 60_000) / 60_000);
  } catch {
    return null;
  }
}

/** Two zones agree when they have the same UTC offset right now (Vancouver = Los Angeles) */
export function sameZone(a: string | null, b: string | null, at: number): boolean {
  if (!a || !b) return false;
  const x = offsetMinutes(a, at), y = offsetMinutes(b, at);
  return x !== null && x === y;
}

/** Windows time zone ids (tzutil /s) for the zones zoneFor can return */
export const WINDOWS_ZONES: Record<string, string> = {
  'America/Los_Angeles': 'Pacific Standard Time', 'America/Denver': 'Mountain Standard Time', 'America/Boise': 'Mountain Standard Time',
  'America/Phoenix': 'US Mountain Standard Time', 'America/Chicago': 'Central Standard Time', 'America/New_York': 'Eastern Standard Time',
  'America/Detroit': 'Eastern Standard Time', 'America/Indiana/Indianapolis': 'US Eastern Standard Time', 'America/Anchorage': 'Alaskan Standard Time',
  'Pacific/Honolulu': 'Hawaiian Standard Time', 'America/Toronto': 'Eastern Standard Time', 'Europe/London': 'GMT Standard Time',
  'Asia/Tokyo': 'Tokyo Standard Time', 'Asia/Singapore': 'Singapore Standard Time', 'Europe/Berlin': 'W. Europe Standard Time',
  'Europe/Paris': 'Romance Standard Time', 'Europe/Amsterdam': 'W. Europe Standard Time', 'Australia/Sydney': 'AUS Eastern Standard Time',
  'Asia/Seoul': 'Korea Standard Time', 'Asia/Hong_Kong': 'China Standard Time', 'Asia/Taipei': 'Taipei Standard Time',
};
