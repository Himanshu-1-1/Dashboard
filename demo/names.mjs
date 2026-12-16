/* The made-up team the demo shows in place of the real one. The standalone demo build (demo/build.mjs) swaps these
   in the code and the data before anything ships; a demo login on the live dashboard (scripts/lock_site.mjs hands
   the list to demo/demo.js inside the locked demo part) swaps them on screen. A made-up name must not already be a
   name in demo/world.js (build.mjs checks). */
export const NAMES = [['Mack', 'Marcus'], ['Shruti', 'Priya'], ['Hemang', 'Daniel'], ['Himanshu', 'Leo'], ['Vansh', 'Omar'], ['Harsh', 'Noel'], ['Pulkit', 'Kian'],
  ['Bilal', 'Idris'], ['Sajeed', 'Soren'], ['Meera', 'Mirren'], ['Ketul', 'Corin'], ['Hemal', 'Maren'], ['Asinpa', 'Northwind'],
  ['Dwivedi', 'Quill'], ['Shrivastava', 'Vale'], ['Thakkar', 'Brannock']];
/* The names a screen can show (first names and the old employer): what the live dashboard's demo login is handed. */
export const SCREEN_NAMES = NAMES.slice(0, 13);
