"use strict";

globalThis.ObservationLocations = (() => {
  // id, region, label key, latitude, longitude, elevation metadata, IANA zone, kind, sources.
  const rows = [
    ["tokyo", "japan", "tokyo", 35.68944, 139.69167, 41.1, "Asia/Tokyo", "city", "https://maps.gsi.go.jp/", "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=139.69167000&lat=35.68944000&outtype=JSON"],
    ["naha", "japan", "naha", 26.21222222222222, 127.67888888888889, 3.8, "Asia/Tokyo", "city", "https://www.city.naha.okinawa.jp/_res/projects/default_project/_page_/001/003/926/nsy2011.pdf", "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=127.67888889&lat=26.21222222&outtype=JSON"],
    ["sapporo", "japan", "sapporo", 43.06417, 141.34694, 18.6, "Asia/Tokyo", "city", "https://maps.gsi.go.jp/", "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=141.34694000&lat=43.06417000&outtype=JSON"],
    ["osaka", "japan", "osaka", 34.68639, 135.52, 15.5, "Asia/Tokyo", "city", "https://maps.gsi.go.jp/", "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=135.52000000&lat=34.68639000&outtype=JSON"],
    ["fukuoka", "japan", "fukuoka", 33.60639, 130.41806, 4.8, "Asia/Tokyo", "city", "https://maps.gsi.go.jp/", "https://cyberjapandata2.gsi.go.jp/general/dem/scripts/getelevation.php?lon=130.41806000&lat=33.60639000&outtype=JSON"],
    ["seoul", "asia", "seoul", 37.566, 126.9784, null, "Asia/Seoul", "city", "https://www.geonames.org/1835848", "https://www.geonames.org/1835848"],
    ["taipei", "asia", "taipei", 25.05306, 121.52639, null, "Asia/Taipei", "city", "https://www.geonames.org/1668341", "https://www.geonames.org/1668341"],
    ["bangkok", "asia", "bangkok", 13.75398, 100.50144, null, "Asia/Bangkok", "city", "https://www.geonames.org/1609350", "https://www.geonames.org/1609350"],
    ["singapore", "asia", "singapore", 1.28967, 103.85007, null, "Asia/Singapore", "city", "https://www.geonames.org/1880252", "https://www.geonames.org/1880252"],
    ["sydney", "oceania", "sydney", -33.86785, 151.20732, null, "Australia/Sydney", "city", "https://www.geonames.org/2147714", "https://www.geonames.org/2147714"],
    ["tekapo", "oceania", "tekapo", -44.00641, 170.48033, null, "Pacific/Auckland", "city", "https://www.geonames.org/2188526", "https://www.geonames.org/2188526"],
    ["london", "europe", "london", 51.50853, -0.12574, null, "Europe/London", "city", "https://www.geonames.org/2643743", "https://www.geonames.org/2643743"],
    ["paris", "europe", "paris", 48.85341, 2.3488, null, "Europe/Paris", "city", "https://www.geonames.org/2988507", "https://www.geonames.org/2988507"],
    ["reykjavik", "europe", "reykjavik", 64.13548, -21.89541, null, "Atlantic/Reykjavik", "city", "https://www.geonames.org/3413829", "https://www.geonames.org/3413829"],
    ["new_york", "north_america", "new_york", 40.71427, -74.00597, 10, "America/New_York", "city", "https://www.geonames.org/5128581", "https://www.geonames.org/5128581"],
    ["los_angeles", "north_america", "los_angeles", 34.05223, -118.24368, 89, "America/Los_Angeles", "city", "https://www.geonames.org/5368361", "https://www.geonames.org/5368361"],
    ["honolulu", "north_america", "honolulu", 21.30694, -157.85833, 5, "Pacific/Honolulu", "city", "https://www.geonames.org/5856195", "https://www.geonames.org/5856195"],
    ["santiago", "south_america", "santiago", -33.45694, -70.64827, null, "America/Santiago", "city", "https://www.geonames.org/3871336", "https://www.geonames.org/3871336"],
    ["ushuaia", "south_america", "ushuaia", -54.81084, -68.31591, null, "America/Argentina/Ushuaia", "city", "https://www.geonames.org/3833367", "https://www.geonames.org/3833367"],
    ["cairo", "africa", "cairo", 30.06263, 31.24967, null, "Africa/Cairo", "city", "https://www.geonames.org/360630", "https://www.geonames.org/360630"],
    ["cape_town", "africa", "cape_town", -33.92584, 18.42322, null, "Africa/Johannesburg", "city", "https://www.geonames.org/3369157", "https://www.geonames.org/3369157"],
    ["north_pole", "polar", "north_pole", 90, 0, 0, "UTC", "pole", "service:sea-level", "service:sea-level"],
    ["south_pole", "polar", "south_pole", -90, 0, 2835, "UTC", "pole", "https://www.nsf.gov/od/opp/ail/amundson-scott-south-pole-station", "https://www.nsf.gov/od/opp/ail/amundson-scott-south-pole-station"],
  ];
  const regions = Object.freeze(["japan", "asia", "oceania", "europe", "north_america", "south_america", "africa", "polar"]);
  const locations = Object.freeze(Object.fromEntries(rows.map(
    ([id, region, nameKey, latitude, longitude, elevation, timeZone, kind, source, elevationSource]) =>
      [id, Object.freeze({ id, region, nameKey, latitude, longitude, elevation, timeZone, kind, source, elevationSource })],
  )));
  return { regions, locations };
})();
