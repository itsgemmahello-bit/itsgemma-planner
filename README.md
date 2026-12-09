# Gem's family hub by @itsgemma__

A free family hub: lists that sort themselves (shopping by aisle, to do, meal ideas, any list you like, with a copy button for WhatsApp) and a calendar for the whole family, colour coded by person. Works on phone and laptop.

Live at https://itsgemma-planner.netlify.app

Built for Netlify: the page is in `public/`, the sign-up, sign-in and saving jobs are in `netlify/functions/`, and each person's hub is stored in Netlify Blobs. No keys or customer data live in this repository. Run the checks with `npm install && npm test`.

The site started life in November 2026 as a Christmas present planner. That was retired on 9 December 2026 and replaced by the hub. A few internal names (the storage bucket, the sign-in cookie, the Klaviyo event) keep their original names on purpose, so nobody already signed up loses their account or their link email.
