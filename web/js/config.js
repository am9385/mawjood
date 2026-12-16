// Public settings of the Supabase project. The publishable key is safe to put in the browser:
// the tables are closed by row level security and only the backend functions can be called.
export const SUPABASE_URL = 'https://kbwukivhvnqwiosixrzg.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_guAB-tYYleyeKwCVisBSJw_FtZi3HWI';

// Mawjood covers Alexandria. These are the districts the patient can search from
// when the browser does not give the location. East to west, like the coast.
export const PLACES = {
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
};
export const DEFAULT_PLACE = 'Sidi Gaber';

// search distance. 50 km from any district covers the whole city (Abu Qir to Hanoville is about 33 km).
export const ALL_CITY_KM = 50;
export const RADII = [[2, '2 km'], [5, '5 km'], [10, '10 km'], [ALL_CITY_KM, 'All Alexandria']];
