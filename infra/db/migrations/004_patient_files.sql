-- One row per file uploaded for a patient. The file itself lives in S3; this is its metadata.
-- PENDING: an upload link was issued. READY: S3 confirmed that the file arrived.
-- The original file name is not stored, because it may contain a patient's name.

CREATE TABLE patient_files (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  patient_id   INT          NOT NULL,
  s3_key       VARCHAR(100) NOT NULL UNIQUE,
  content_type ENUM('PDF', 'JPEG', 'PNG') NOT NULL,
  status       ENUM('PENDING', 'READY')   NOT NULL DEFAULT 'PENDING',
  uploaded_by  VARCHAR(36)  NOT NULL, -- Cognito user ID (the "sub" claim), never the email
  created_at   DATETIME     NOT NULL, -- when the link was issued, in UTC
  uploaded_at  DATETIME     NULL,     -- when the file arrived, in UTC
  INDEX idx_patient_files_list (patient_id, status, uploaded_at),
  FOREIGN KEY (patient_id) REFERENCES patients(id)
);
