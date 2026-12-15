CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  company TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer','driver','admin')),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  discount_pct INTEGER NOT NULL DEFAULT 0 CHECK (discount_pct BETWEEN 0 AND 50), -- corporate package
  premium_until TIMESTAMPTZ,                                                     -- driver subscription
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prices are whole kwacha. Admins edit them in the dashboard.
CREATE TABLE IF NOT EXISTS truck_types (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  max_tonnes DOUBLE PRECISION NOT NULL,
  base_fee INTEGER NOT NULL,
  per_km INTEGER NOT NULL,
  sort INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value INTEGER NOT NULL);

CREATE TABLE IF NOT EXISTS trucks (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER NOT NULL REFERENCES users(id),
  type TEXT NOT NULL REFERENCES truck_types(id),
  make TEXT NOT NULL,
  plate TEXT NOT NULL UNIQUE,
  capacity_t DOUBLE PRECISION NOT NULL,
  town TEXT NOT NULL,
  lat DOUBLE PRECISION NOT NULL,
  lng DOUBLE PRECISION NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
  available BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  ref TEXT NOT NULL UNIQUE,
  customer_id INTEGER NOT NULL REFERENCES users(id),
  truck_id INTEGER REFERENCES trucks(id),
  truck_type TEXT NOT NULL REFERENCES truck_types(id),
  cargo_type TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  weight_t DOUBLE PRECISION NOT NULL,
  pickup_town TEXT NOT NULL, pickup_address TEXT NOT NULL,
  pickup_lat DOUBLE PRECISION NOT NULL, pickup_lng DOUBLE PRECISION NOT NULL,
  dropoff_town TEXT NOT NULL, dropoff_address TEXT NOT NULL,
  dropoff_lat DOUBLE PRECISION NOT NULL, dropoff_lng DOUBLE PRECISION NOT NULL,
  pickup_date DATE NOT NULL,
  distance_km INTEGER NOT NULL,
  route JSONB NOT NULL,
  price INTEGER NOT NULL,
  commission INTEGER,          -- fixed when a driver accepts
  payment_method TEXT NOT NULL CHECK (payment_method IN ('mtn','airtel','zamtel','card','cash')),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','held','released','refunded')),
  -- no_truck: nobody is holding the request, the customer must look again
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested','no_truck','accepted','in_transit','delivered','completed','cancelled')),
  progress DOUBLE PRECISION NOT NULL DEFAULT 0,
  rating INTEGER CHECK (rating BETWEEN 1 AND 5),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One truck can only carry one job at a time, even if two requests are accepted at once.
CREATE UNIQUE INDEX IF NOT EXISTS one_active_job_per_truck
  ON bookings (truck_id) WHERE status IN ('accepted','in_transit');
CREATE INDEX IF NOT EXISTS bookings_customer ON bookings (customer_id);

CREATE TABLE IF NOT EXISTS booking_declines (
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  truck_id INTEGER NOT NULL REFERENCES trucks(id),
  PRIMARY KEY (booking_id, truck_id)
);

CREATE TABLE IF NOT EXISTS booking_events (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
