-- sqlfluff:dialect:bigquery
-- project/dataset placeholders are rendered before this SQL is executed.
CREATE OR REPLACE TABLE `{{project}}.{{dataset}}.rpt_leads_by_source_daily` AS
SELECT
  signup_date,
  lead_source,
  COUNT(*) AS leads,
  CASE lead_source
    WHEN 'google' THEN 'Google Ads'
    WHEN 'facebook' THEN 'Facebook'
    WHEN 'instagram' THEN 'Instagram'
    WHEN 'linkedin' THEN 'LinkedIn'
    WHEN 'email' THEN 'Email'
    WHEN 'organic' THEN 'Organic'
    WHEN 'direct' THEN 'Direct'
    WHEN 'other' THEN 'Other'
    ELSE 'Unknown'
  END AS lead_source_label,
  snapshot_date,
  MAX(extracted_at) AS refreshed_at
FROM `{{project}}.{{dataset}}.contacts`
WHERE snapshot_date = (SELECT MAX(snapshot_date) FROM `{{project}}.{{dataset}}.contacts`)
  AND signup_date IS NOT NULL
GROUP BY signup_date, lead_source, lead_source_label, snapshot_date;
