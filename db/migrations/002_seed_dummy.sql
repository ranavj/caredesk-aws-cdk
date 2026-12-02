-- Dummy data for the learning environment only (no real patients)

INSERT INTO patients (name, ward) VALUES
  ('Rahul Test', 'W1'),
  ('Priya Test', 'W2'),
  ('Anil Test',  'W3');

INSERT INTO doctors (name, specialty) VALUES
  ('Dr. Mehta Test', 'Cardiology'),
  ('Dr. Khan Test',  'General');

INSERT INTO appointments (patient_id, doctor_id, start_time) VALUES
  (1, 1, '2026-11-28 10:00:00'),
  (2, 1, '2026-11-28 10:30:00'),
  (1, 2, '2026-11-29 09:00:00');
