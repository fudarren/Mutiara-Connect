"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import type { ConstructionUpdate } from "@/types";

type MapDetails = Pick<ConstructionUpdate, "affectedArea" | "detourRoutes" | "pedestrianRoutes" | "source" | "geometryAccuracy" | "impactBasis" | "trafficRestriction">;
export type MappedUpdate = ConstructionUpdate & { recordId: string; zoneId: string };
export type ConstructionZone = { zoneId: string; name: string };

type ConstructionRow = Pick<ConstructionUpdate, "title" | "description" | "workType" | "status" | "impactLevel" | "startDate" | "endDate" | "isUrgent" | "isPublished" | "lastUpdated"> & {
  updateId: string;
  zoneId: string;
  publicSlug: string | null;
  affectedAreas: string;
  workingHours: string | null;
  pedestrianAccessInfo: string | null;
  businessAccessInfo: string | null;
  mapDetails: MapDetails;
};

const fields = "updateId,zoneId,publicSlug,title,description,workType,status,impactLevel,startDate,endDate,isUrgent,isPublished,lastUpdated,affectedAreas,workingHours,pedestrianAccessInfo,businessAccessInfo,mapDetails";

function mapUpdate(row: ConstructionRow): MappedUpdate {
  const { updateId, publicSlug, mapDetails, affectedAreas, workingHours, pedestrianAccessInfo, businessAccessInfo, ...details } = row;
  return {
    ...details, ...mapDetails,
    recordId: updateId,
    updateId: publicSlug ?? updateId,
    affectedRoads: affectedAreas.split(",").map((road) => road.trim()).filter(Boolean),
    workingHours: workingHours ?? "",
    pedestrianAccessInfo: pedestrianAccessInfo ?? "",
    businessAccessInfo: businessAccessInfo ?? "",
  };
}

async function readUpdates(staff: boolean) {
  const client = createClient();
  let rows = client.from("ConstructionUpdate").select(fields).is("archivedAt", null).not("mapDetails", "is", null);
  if (!staff) rows = rows.eq("isPublished", true);
  return Promise.all([
    rows.order("lastUpdated", { ascending: false }).returns<ConstructionRow[]>(),
    staff ? client.from("Zone").select("zoneId,name").order("name").returns<ConstructionZone[]>() : null,
  ]);
}

export function useConstructionUpdates(staff = false) {
  const [updates, setUpdates] = useState<MappedUpdate[]>([]);
  const [zones, setZones] = useState<ConstructionZone[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const storeResult = useCallback(([result, zoneResult]: Awaited<ReturnType<typeof readUpdates>>) => {
    if (result.error || zoneResult?.error || !result.data) {
      console.error("Unable to load construction updates.", result.error ?? zoneResult?.error);
      setError("Unable to load construction updates. Refresh to try again.");
    } else {
      setUpdates(result.data.map(mapUpdate));
      setZones(zoneResult?.data ?? []);
      setError("");
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let active = true;
    void readUpdates(staff).then((result) => { if (active) storeResult(result); });
    return () => { active = false; };
  }, [staff, storeResult]);

  return { updates, zones, loading, error, reload: () => readUpdates(staff).then(storeResult) };
}

export async function saveUpdate(update: ConstructionUpdate, zoneId: string, staffId: string, recordId?: string) {
  const { affectedArea, detourRoutes, pedestrianRoutes, source, impactBasis, trafficRestriction, geometryAccuracy } = update;
  const values = {
    zoneId, title: update.title, description: update.description, workType: update.workType,
    affectedAreas: update.affectedRoads.join(", "), status: update.status, impactLevel: update.impactLevel,
    startDate: update.startDate, endDate: update.endDate, isUrgent: update.isUrgent, isPublished: update.isPublished,
    workingHours: update.workingHours, pedestrianAccessInfo: update.pedestrianAccessInfo,
    businessAccessInfo: update.businessAccessInfo,
    mapDetails: { affectedArea, detourRoutes, pedestrianRoutes, source, impactBasis, trafficRestriction, geometryAccuracy },
  };
  const table = createClient().from("ConstructionUpdate");
  const query = recordId
    ? table.update(values, { count: "exact" }).eq("updateId", recordId)
    : table.insert({ ...values, managedByStaffId: staffId }, { count: "exact" });
  const { count, error } = await query;
  if (error || count !== 1) console.error("Unable to save construction update.", error ?? `Affected rows: ${count}`);
  return !error && count === 1;
}

export async function removeUpdate(recordId: string) {
  const { count, error } = await createClient().from("ConstructionUpdate")
    .update({ archivedAt: new Date().toISOString(), isPublished: false }, { count: "exact" }).eq("updateId", recordId);
  if (error || count !== 1) console.error("Unable to archive construction update.", error ?? `Affected rows: ${count}`);
  return !error && count === 1;
}
