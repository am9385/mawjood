// Public settings of the Supabase project. The publishable key is safe to put in the browser:
// the tables are closed by row level security and only the backend functions can be called.
export const SUPABASE_URL = 'https://kbwukivhvnqwiosixrzg.supabase.co';
// where a user writes about his data (an email or a phone); the privacy page shows it when it is not empty
export const CONTACT = '';
export const SUPABASE_KEY = 'sb_publishable_guAB-tYYleyeKwCVisBSJw_FtZi3HWI';

// Mawjood covers two cities, Alexandria and Cairo. These are the districts the patient can search from
// when the browser does not give the location. Alexandria east to west, like the coast; Cairo north to south.
export const CITIES = {
  Alexandria: {
    'Abu Qir': [31.3175, 30.0628],
    'Montaza': [31.2845, 30.0170],
    'Mandara': [31.2782, 30.0128],
    'Miami': [31.2668, 29.9985],
    'Sidi Bishr': [31.2622, 29.9902],
    'Louran': [31.2500, 29.9790],
    'Gleem': [31.2412, 29.9625],
    'Stanley': [31.2372, 29.9505],
    'Roushdy': [31.2312, 29.9592],
    'Kafr Abdo': [31.2290, 29.9560],
    'Sidi Gaber': [31.2192, 29.9425],
    'Cleopatra': [31.2210, 29.9335],
    'Smouha': [31.2050, 29.9480],
    'Ibrahimia': [31.2105, 29.9215],
    'Raml Station': [31.2005, 29.9002],
    'Mansheya': [31.1985, 29.8930],
    'Bahary': [31.2052, 29.8795],
    'Moharam Bek': [31.1880, 29.9150],
    'Dekheila': [31.1240, 29.8205],
    'Agami': [31.0985, 29.7695],
    'Hanoville': [31.0905, 29.7600],
  },
  Cairo: {
    'El Marg': [30.1520, 31.3360],
    'Ain Shams': [30.1310, 31.3285],
    'Shubra': [30.0950, 31.2450],
    'Heliopolis': [30.0911, 31.3226],
    'Abbassia': [30.0723, 31.2840],
    'Zamalek': [30.0609, 31.2197],
    'Nasr City': [30.0566, 31.3301],
    'Downtown': [30.0459, 31.2421],
    'Garden City': [30.0360, 31.2311],
    'Sayeda Zeinab': [30.0300, 31.2400],
    'New Cairo': [30.0300, 31.4700],
    'Mokattam': [30.0200, 31.3010],
    'Old Cairo': [30.0060, 31.2300],
    'Maadi': [29.9602, 31.2569],
    'Helwan': [29.8500, 31.3340],
  },
};
export const PLACES = Object.assign({}, ...Object.values(CITIES));
export const cityOfPlace = p => Object.keys(CITIES).find(c => CITIES[c][p]) || null;
// the city of a point: the city of the nearest district
export function cityOf(lat, lng) {
  let best = 'Alexandria', d = 1e9;
  for (const [c, ps] of Object.entries(CITIES)) for (const [a, b] of Object.values(ps)) {
    const x = (a - lat) ** 2 + (b - lng) ** 2; if (x < d) { d = x; best = c; }
  }
  return best;
}
export const DEFAULT_PLACE = 'Sidi Gaber';

// search distance. 50 km covers the whole city (Abu Qir to Hanoville is about 33 km, El Marg to Helwan about 35 km);
// the database keeps "all the city" inside the patient's city, so a nearby governorate is never mixed in.
export const ALL_CITY_KM = 50;
export const RADII = [[2, '2 km'], [5, '5 km'], [10, '10 km'], [ALL_CITY_KM, 'All the city']];
