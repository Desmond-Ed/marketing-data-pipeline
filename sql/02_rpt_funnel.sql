-- sqlfluff:dialect:bigquery
-- project/dataset placeholders are rendered before this SQL is executed.
CREATE OR REPLACE TABLE `{{project}}.{{dataset}}.rpt_funnel` AS
SELECT
  lifecycle_stage,
  CASE lifecycle_stage
    WHEN 'subscriber' THEN 1
    WHEN 'lead' THEN 2
    WHEN 'marketingqualifiedlead' THEN 3
    WHEN 'salesqualifiedlead' THEN 4
    WHEN 'opportunity' THEN 5
    WHEN 'customer' THEN 6
    ELSE 99
  END AS stage_order,
  lead_source,
  COUNT(*) AS contacts,
  CASE lifecycle_stage
    WHEN 'subscriber' THEN 'Subscriber'
    WHEN 'lead' THEN 'Lead'
    WHEN 'marketingqualifiedlead' THEN 'Marketing Qualified Lead (MQL)'
    WHEN 'salesqualifiedlead' THEN 'Sales Qualified Lead (SQL)'
    WHEN 'opportunity' THEN 'Opportunity'
    WHEN 'customer' THEN 'Customer'
    ELSE 'Other'
  END AS lifecycle_stage_label,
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
GROUP BY
  lifecycle_stage,
  stage_order,
  lead_source,
  lifecycle_stage_label,
  lead_source_label,
  snapshot_date;
