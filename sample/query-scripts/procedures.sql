SET markup csv ON QUOTE off
SET trimspool ON
SET feedback off

-- QUERY START
SELECT
  p.owner,
  p.object_name AS package_name,
  p.procedure_name,
  p.object_type,
  CASE
    WHEN EXISTS (
      SELECT 1 FROM all_arguments a
      WHERE a.owner        = p.owner
        AND a.package_name = p.object_name
        AND a.object_name  = p.procedure_name
        AND a.position     = 0
        AND a.argument_name IS NULL
    ) THEN 'FUNCTION'
    ELSE 'PROCEDURE'
  END AS subprogram_type
FROM all_procedures p
WHERE p.owner IN ('CO', 'HR', 'SH')
  AND p.procedure_name IS NOT NULL
ORDER BY p.object_name, p.procedure_name;
-- QUERY END

EXIT
