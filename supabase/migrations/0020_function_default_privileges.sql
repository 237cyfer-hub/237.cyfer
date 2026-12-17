-- PostgreSQL grants EXECUTE on new functions to PUBLIC by default. A schema-
-- scoped default-privilege REVOKE cannot cancel that global default, so clear
-- it for existing public functions and for future functions created by postgres.
revoke execute on all functions in schema public from public;

alter default privileges for role postgres
  revoke execute on functions from public;
