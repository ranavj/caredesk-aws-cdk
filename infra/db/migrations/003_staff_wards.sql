-- Which ward(s) each staff user works in. Used for ward-based access checks.
-- user_sub is the Cognito user ID (the "sub" claim), never the email.

CREATE TABLE staff_wards (
  user_sub VARCHAR(36) NOT NULL,
  ward     VARCHAR(20) NOT NULL,
  PRIMARY KEY (user_sub, ward)
);