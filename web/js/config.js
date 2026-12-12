// Public settings of the Supabase project. The publishable key is safe to put in the browser:
// the tables are closed by row level security and only the backend functions can be called.
export const SUPABASE_URL = 'https://kbwukivhvnqwiosixrzg.supabase.co';
export const SUPABASE_KEY = 'sb_publishable_guAB-tYYleyeKwCVisBSJw_FtZi3HWI';

// places used when the browser does not give the location (demo)
export const PLACES = {
  'New Alamein': [30.8300, 28.9500],
  'El Alamein': [30.8390, 28.9890],
  'Alexandria (Smouha)': [31.2100, 29.9400],
};
