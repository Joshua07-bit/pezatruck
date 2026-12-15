# PEZATRUCK

A truck booking platform for Zambia. Customers get a price and book a truck, truck owners accept jobs, and admins run the platform.

## Run it

1. Install **Node.js 22.12 or newer** from https://nodejs.org (choose LTS).
2. In VS Code choose **File > Open Folder** and pick this `pezatruck` folder.
3. Open **Terminal > New Terminal** and type:

   ```
   npm install
   npm run dev
   ```

4. Open http://localhost:5173 in your browser.

Press `Ctrl+C` in the terminal to stop.

If PowerShell says running scripts is disabled, click the arrow beside `+` in the terminal panel, choose **Command Prompt**, and run the commands there.

## Try a full trip

The login page has a button for each demo account. All use the password `demo1234`.

| Account  | Phone        |
|----------|--------------|
| Customer | 0970 000 002 |
| Driver   | 0970 000 010 |
| Admin    | 0970 000 001 |

Open the customer in a normal window and the driver in a private (incognito) window.

1. Customer: book a light truck from Lusaka and choose **Demo Driver**.
2. Driver: accept the job.
3. Customer: pay (test mode, no real money).
4. Driver: start the trip, then press **Demo drive**.
5. Customer: watch the truck move on the map.
6. Driver: press **Goods delivered**. Customer: confirm and rate.

`npm run reset-db` (with the app stopped) clears everything and starts again.

## What is where

```
server/src/
  schema.sql      database tables
  pricing.js      price formula and which trucks suit which cargo
  matching.js     how trucks are ranked
  roads.js        towns and road distances
  payments.js     payment provider (test mode)
  jobs.js         passing a job to the next truck, who can see a booking
  routes/         the API: auth, bookings, driver, admin
web/src/
  pages/          one file per screen
  components/     map, truck drawings, small shared parts
  styles.css      all colours and layout
```

`npm test` checks pricing, matching, permissions and the full trip.

## Use a real PostgreSQL server

The app starts with a PostgreSQL database built in, saved in `server/data`. To use your own server, copy `server/.env.example` to `server/.env` and set `DATABASE_URL`. The tables are created for you.

## Before real customers use it

- **Payments** are in test mode. Connect a mobile money provider in `server/src/payments.js`. Also charge the premium fee there (`/premium` in `server/src/routes/driver.js`).
- **Prices** are examples. Set real ones in the dashboard under Rates.
- **Distances** are approximate, from a table of main roads in `roads.js`. Replace `routeBetween()` with the Google Routes API for exact ones.
- **Map** pictures come from OpenStreetMap's free server, which is for light use. Use Google Maps or a paid tile service for a busy site.
- **Phone numbers** are not checked by SMS code, and there is no password reset yet.
- **Truck papers** are not uploaded. The admin checks them outside the app.
- **Location** sharing needs HTTPS on a real phone, and stops when the driver closes the page. A React Native app is the way to track in the background.
- Set `NODE_ENV=production`, `JWT_SECRET`, `ADMIN_PHONE`, `ADMIN_PASSWORD` and `DATABASE_URL`, then run `npm run build` and `npm start`. Demo accounts are not created in production.
