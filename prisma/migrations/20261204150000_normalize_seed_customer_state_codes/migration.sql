UPDATE "customers"
SET "state" = CASE LOWER(BTRIM("state"))
    WHEN 'texas' THEN 'TX'
    WHEN 'colorado' THEN 'CO'
    WHEN 'washington' THEN 'WA'
    ELSE "state"
END
WHERE LOWER(BTRIM("state")) IN ('texas', 'colorado', 'washington');
