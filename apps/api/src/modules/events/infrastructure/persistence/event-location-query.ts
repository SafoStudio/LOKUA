export const snapshotDistrict = `district.id = (
  SELECT candidate.id FROM districts candidate
  WHERE candidate.city_id = snapshot.city_id
    AND (
      ST_Covers(CAST(candidate.boundary AS geometry), CAST(snapshot.coordinates AS geometry))
      OR (candidate.boundary IS NULL AND candidate.id = snapshot.district_id)
    )
  ORDER BY (candidate.id = snapshot.district_id) DESC NULLS LAST, candidate.id
  LIMIT 1
)`;
export const areaPoint = `COALESCE(
  CAST(district.center AS geometry),
  ST_SetSRID(ST_MakePoint(city.longitude, city.latitude), 4326)
)`;
