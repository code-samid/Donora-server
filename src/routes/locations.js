import { Router } from "express";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import path from "path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const locations = JSON.parse(readFileSync(path.join(__dirname, "../data/locations.json"), "utf-8"));

const router = Router();

// All 64 districts
router.get("/districts", (req, res) => {
  res.json({ districts: locations.districts });
});

// Upazilas, optionally filtered by ?district_id= or ?district= (name)
router.get("/upazilas", (req, res) => {
  const { district_id, district } = req.query;
  let upazilas = locations.upazilas;

  if (district_id) {
    upazilas = upazilas.filter((u) => u.district_id === String(district_id));
  } else if (district) {
    const match = locations.districts.find((d) => d.name.toLowerCase() === String(district).toLowerCase());
    if (match) upazilas = upazilas.filter((u) => u.district_id === match.id);
    else upazilas = [];
  }

  res.json({ upazilas });
});

export default router;
