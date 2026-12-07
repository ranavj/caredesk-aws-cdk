-- Core schema: patients, doctors and the appointments join table (many-to-many)

CREATE TABLE patients (
  id   INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100) NOT NULL,
  ward VARCHAR(20)  NOT NULL
);

CREATE TABLE doctors (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  name      VARCHAR(100) NOT NULL,
  specialty VARCHAR(50)  NOT NULL
);

-- Default ON DELETE RESTRICT: a doctor or patient with appointments cannot be deleted
CREATE TABLE appointments (
  id         INT AUTO_INCREMENT PRIMARY KEY,
  patient_id INT      NOT NULL,
  doctor_id  INT      NOT NULL,
  start_time DATETIME NOT NULL, -- stored in UTC
  status     ENUM('booked', 'done', 'cancelled') NOT NULL DEFAULT 'booked',
  FOREIGN KEY (patient_id) REFERENCES patients(id),
  FOREIGN KEY (doctor_id)  REFERENCES doctors(id)
);
