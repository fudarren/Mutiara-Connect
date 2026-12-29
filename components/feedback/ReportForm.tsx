"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Point, Position } from "geojson";
import { PortalIcon } from "@/components/PortalIcons";
import { stationLocations } from "@/lib/officialMutiara";
import {
  GENERAL_FEEDBACK, MAX_DESCRIPTION, complaintTips, complaintTypes, describePlace,
  feedbackExample, findNearby, reportKinds, stationName, titleFrom,
} from "@/lib/reporting";
import { listOpenConstructionSites, submitComplaint, uploadComplaintPhoto, type StoredComplaint } from "@/lib/supabase/complaints";
import type { FeedbackCategory, FeedbackKind } from "@/types/feedback";

const FeedbackLocationMap = dynamic(() => import("./FeedbackLocationMap"), {
  ssr: false,
  loading: () => <div className="grid h-[320px] place-items-center bg-[#f3f6f7] text-[14px] text-[#5b6b72]">Loading map</div>,
});

type Place = { station: string; address: string; coordinates: Point; pinned: boolean };
type Photo = { blob: Blob; preview: string; savedAs?: string };
type Errors = Partial<Record<"type" | "location" | "description" | "photo" | "submit", string>>;

const question = "text-[15px] font-semibold text-[#1b2b33]";
const hint = "text-[14px] leading-5 text-[#5b6b72]";
const control = "w-full rounded-lg border bg-white px-3 text-[16px] text-[#1b2b33] sm:text-[15px]";
const primaryButton = "inline-flex h-11 items-center justify-center rounded-lg bg-[#087b84] px-5 text-[15px] font-semibold text-white transition-colors hover:bg-[#066a72] disabled:opacity-60";
const quietButton = "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-[#cfd9dd] bg-white px-4 text-[15px] font-medium text-[#1b2b33] transition-colors hover:border-[#087b84] hover:text-[#087b84] disabled:opacity-60";

const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** Makes phone photos small enough to upload. Redrawing also removes the GPS position stored inside them. */
async function preparePhoto(file: File): Promise<Photo | null> {
  try {
    const image = await createImageBitmap(file);
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    image.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    return blob && { blob, preview: URL.createObjectURL(blob) };
  } catch {
    return null;
  }
}

function ErrorText({ id, children }: { id: string; children?: string }) {
  return children ? <p id={id} role="alert" className="text-[14px] leading-5 text-[#b3202a]">{children}</p> : null;
}

/** Asks the same questions as the Telegram bot. Both read them from lib/reporting.ts. */
export function ReportForm({ userId, onStation, onSubmitted }: { userId: string; onStation: (station: string | null) => void; onSubmitted: (report: StoredComplaint) => void }) {
  const [step, setStep] = useState<"edit" | "review" | "sent">("edit");
  const [returned, setReturned] = useState(false);
  const [kind, setKind] = useState<FeedbackKind>("Complaint");
  const [category, setCategory] = useState<FeedbackCategory | null>(null);
  const [place, setPlace] = useState<Place | null>(null);
  const [locating, setLocating] = useState(false);
  const [description, setDescription] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const latestPick = useRef(0);
  const preview = photo?.preview;

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  const chosenStation = kind === "Complaint" && place ? stationName(place.station) : null;
  useEffect(() => onStation(chosenStation), [onStation, chosenStation]);

  const isComplaint = kind === "Complaint";
  const type = complaintTypes.find(({ value }) => value === category);
  const setError = (field: keyof Errors, message?: string) => setErrors((current) => ({ ...current, [field]: message }));

  async function pick(position: Position) {
    const id = ++latestPick.current;
    const nearby = findNearby(position, await listOpenConstructionSites());
    if (id !== latestPick.current) return;
    setLocating(false);
    if (!nearby) {
      setPlace(null);
      setError("location", "That place is more than 1 km from the LRT Mutiara Line. If the problem is caused by the LRT works, choose the nearest station. For anything else, please contact your local council.");
      return;
    }
    setPlace({ station: nearby.station.label, address: describePlace(nearby), coordinates: { type: "Point", coordinates: position }, pinned: true });
    setError("location");
  }

  function useMyLocation() {
    const failed = (message: string) => {
      setLocating(false);
      setError("location", message);
    };
    if (!navigator.geolocation) return failed("This browser cannot share your location. Choose a station instead.");
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => void pick([Number(coords.longitude.toFixed(5)), Number(coords.latitude.toFixed(5))]),
      ({ code, PERMISSION_DENIED }) => failed(code === PERMISSION_DENIED
        ? "Location is blocked for this website. Allow it in your browser settings, select the place on the map, or choose a station."
        : "We could not find your location. Select the place on the map, or choose a station."),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  }

  function chooseStation(label: string) {
    latestPick.current++;
    setLocating(false);
    const station = stationLocations.find((item) => item.label === label);
    setPlace(station ? { station: label, address: label, coordinates: station.coordinates, pinned: false } : null);
    setError("location");
  }

  async function choosePhoto(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    const prepared = await preparePhoto(file);
    setError("photo", prepared ? undefined : "We could not open that file. Choose a JPG, PNG or WebP photo.");
    if (prepared) setPhoto(prepared);
  }

  function review(event: React.FormEvent) {
    event.preventDefault();
    const next: Errors = {
      type: isComplaint && !type ? "Choose the type of problem. If you are not sure, pick the closest one." : undefined,
      location: isComplaint && !place ? "Tell us where the problem is." : undefined,
      description: description.trim() ? undefined : isComplaint ? "Describe what happened." : "Write your feedback.",
    };
    setErrors(next);
    const firstProblem = next.type ? "report-type-0" : next.location ? "report-station" : next.description ? "report-description" : null;
    if (firstProblem) document.getElementById(firstProblem)?.focus();
    else setStep("review");
  }

  async function submit() {
    if (busy) return;
    setBusy(true);
    setErrors({});
    let savedAs = photo?.savedAs ?? null;
    if (photo && !savedAs) {
      savedAs = await uploadComplaintPhoto(userId, photo.blob);
      if (!savedAs) {
        setBusy(false);
        setError("submit", "Your photo could not be uploaded, so nothing was sent. Try again, or go back and remove the photo.");
        return;
      }
      // A retry must not upload the same photo twice.
      setPhoto({ ...photo, savedAs });
    }
    const text = description.trim();
    const { data: report } = await submitComplaint({
      kind,
      category: isComplaint && type ? type.value : GENERAL_FEEDBACK.category,
      title: titleFrom(text),
      description: text,
      locationAddress: isComplaint && place ? place.address : GENERAL_FEEDBACK.address,
      locationCoordinates: isComplaint && place ? place.coordinates : null,
      photoEvidenceUrl: savedAs,
    });
    setBusy(false);
    if (!report) {
      setError("submit", `Your ${kind.toLowerCase()} was not confirmed as saved. Check Your reports below before you try again.`);
      return;
    }
    setReference(report.referenceNumber);
    setStep("sent");
    onSubmitted(report);
  }

  function startAgain() {
    setCategory(null);
    setPlace(null);
    setDescription("");
    setPhoto(null);
    setErrors({});
    setReturned(true);
    setStep("edit");
  }

  if (step === "sent") {
    return (
      <div className="grid justify-items-start gap-4 p-5 sm:p-6">
        <span className="grid size-10 place-items-center rounded-full bg-[#e3f1e7] text-[#24733b]"><PortalIcon name="check" size={20} /></span>
        <div>
          <h2 ref={focusOnMount} tabIndex={-1} className="text-[20px] font-semibold outline-none">{kind} sent</h2>
          <p className={`mt-1 ${hint}`}>The project team will review it. You can follow its progress in Your reports below.</p>
        </div>
        <div>
          <p className={hint}>Reference number</p>
          <p className="mt-1 break-all font-mono text-[15px] text-[#1b2b33]">{reference}</p>
        </div>
        <button type="button" onClick={startAgain} className={quietButton}>Send another report</button>
      </div>
    );
  }

  if (step === "review") {
    const rows: [string, React.ReactNode][] = [
      ...(isComplaint && type && place ? [
        ["Problem", type.label],
        ["Location", place.pinned ? `${place.station}, at the pin you placed` : place.station],
      ] as [string, string][] : []),
      [isComplaint ? "What happened" : "Your feedback", <span key="text" className="whitespace-pre-wrap break-words">{description.trim()}</span>],
      // eslint-disable-next-line @next/next/no-img-element -- local preview that has not been uploaded
      ["Photo", photo ? <img key="photo" src={photo.preview} alt="Your photo" className="max-h-48 rounded-lg" /> : "None"],
    ];
    return (
      <div className="grid gap-5 p-5 sm:p-6">
        <div>
          <h2 ref={focusOnMount} tabIndex={-1} className="text-[20px] font-semibold outline-none">Check your {kind.toLowerCase()}</h2>
          <p className={`mt-1 ${hint}`}>Nothing is sent until you press Submit.</p>
        </div>
        <dl className="divide-y divide-[#e6ecee] border-y border-[#e6ecee]">
          {rows.map(([label, value]) => (
            <div key={label} className="grid gap-1 py-3 sm:grid-cols-[140px_minmax(0,1fr)] sm:gap-4">
              <dt className={hint}>{label}</dt>
              <dd className="min-w-0 text-[15px] leading-6 text-[#1b2b33]">{value}</dd>
            </div>
          ))}
        </dl>
        <ErrorText id="submit-error">{errors.submit}</ErrorText>
        <div className="flex flex-wrap gap-3">
          <button type="button" disabled={busy} onClick={submit} className={primaryButton}>{busy ? "Sending" : `Submit ${kind.toLowerCase()}`}</button>
          <button type="button" disabled={busy} onClick={() => { setReturned(true); setErrors({}); setStep("edit"); }} className={quietButton}>Go back and edit</button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={review} noValidate className="grid gap-7 p-5 sm:p-6">
      <fieldset className="grid gap-3">
        <legend ref={returned ? focusOnMount : undefined} tabIndex={-1} className={`mb-3 outline-none ${question}`}>What would you like to send?</legend>
        <div className="grid grid-cols-2 gap-1 rounded-[10px] bg-[#edf2f3] p-1">
          {reportKinds.map(({ value }) => (
            <label key={value} className={`flex h-10 cursor-pointer items-center justify-center rounded-md text-[15px] transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#087b84] ${kind === value ? "bg-white font-semibold text-[#087b84] shadow-[0_1px_2px_rgba(27,43,51,0.14)]" : "text-[#4d5d64] hover:text-[#1b2b33]"}`}>
              <input type="radio" name="kind" value={value} checked={kind === value} onChange={() => { setKind(value); setErrors({}); }} className="sr-only" />
              {value}
            </label>
          ))}
        </div>
        <p className={hint}>{sentence(reportKinds.find(({ value }) => value === kind)!.help)}.</p>
      </fieldset>

      {isComplaint && (
        <>
          <fieldset className="min-w-0" aria-describedby={errors.type ? "type-error" : undefined}>
            <legend className={`mb-3 ${question}`}>What type of problem is it?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {complaintTypes.map((item, index) => (
                <label key={item.value} className={`flex cursor-pointer gap-3 rounded-lg border p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#087b84] ${category === item.value ? "border-[#087b84] bg-[#eff8f8]" : errors.type ? "border-[#b3202a]" : "border-[#cfd9dd] hover:border-[#8fa5ad]"}`}>
                  <input id={`report-type-${index}`} type="radio" name="type" value={item.value} checked={category === item.value} onChange={() => { setCategory(item.value); setError("type"); }} className="mt-1 size-4 shrink-0 accent-[#087b84] outline-none" />
                  <span>
                    <span className="block text-[15px] font-medium text-[#1b2b33]">{item.label}</span>
                    <span className={`block ${hint}`}>{sentence(item.help)}</span>
                  </span>
                </label>
              ))}
            </div>
            <div className="mt-2"><ErrorText id="type-error">{errors.type}</ErrorText></div>
          </fieldset>

          <fieldset className="min-w-0">
            <legend className={question}>Where is it?</legend>
            <p className={`mt-1 ${hint}`}>Use your location if you are there now, or select the place on the map.</p>
            <div className={`mt-3 overflow-hidden rounded-xl border ${errors.location ? "border-[#b3202a]" : "border-[#cfd9dd]"}`}>
              <FeedbackLocationMap point={place?.coordinates ?? null} onPick={pick} />
              <div className="grid gap-3 border-t border-[#e6ecee] p-3 sm:grid-cols-2">
                <button type="button" disabled={locating} onClick={useMyLocation} className={quietButton}>{locating ? "Finding your location" : "Use my location"}</button>
                <select id="report-station" aria-label="Nearest LRT station" aria-invalid={Boolean(errors.location)} aria-describedby="location-status" value={place?.station ?? ""} onChange={(event) => chooseStation(event.target.value)} className={`${control} h-11 border-[#cfd9dd]`}>
                  <option value="">Choose the nearest station</option>
                  {stationLocations.map(({ label }) => <option key={label} value={label}>{stationName(label)}</option>)}
                </select>
              </div>
            </div>
            <div id="location-status" aria-live="polite" className="mt-2">
              {errors.location
                ? <p className="text-[14px] leading-5 text-[#b3202a]">{errors.location}</p>
                : place && <p className={hint}>{place.pinned ? `Pin placed near ${stationName(place.station)} station. If it is not in the right spot, select the correct place on the map.` : `${place.station}. For an exact spot, select it on the map.`}</p>}
            </div>
          </fieldset>
        </>
      )}

      <div className="grid gap-2">
        <label htmlFor="report-description" className={question}>{isComplaint ? "What happened?" : "What would you like to tell us?"}</label>
        <p id="description-hint" className={hint}>{isComplaint ? `Tell us ${complaintTips[0]}, ${complaintTips[1]}, and ${complaintTips[2]}.` : "Write your suggestion, compliment or question."}</p>
        <textarea id="report-description" rows={5} maxLength={MAX_DESCRIPTION} value={description} onChange={(event) => { setDescription(event.target.value); setError("description"); }} aria-invalid={Boolean(errors.description)} aria-describedby={`description-example description-hint${errors.description ? " description-error" : ""}`} className={`${control} resize-y py-2.5 leading-6 ${errors.description ? "border-[#b3202a]" : "border-[#cfd9dd]"}`} />
        <ErrorText id="description-error">{errors.description}</ErrorText>
        <p id="description-example" className={hint}>Example: {isComplaint ? (type ?? complaintTypes[0]).example : feedbackExample}</p>
      </div>

      <div className="grid justify-items-start gap-2">
        <p className={question}>Photo <span className="font-normal text-[#5b6b72]">(optional)</span></p>
        {photo && (
          // eslint-disable-next-line @next/next/no-img-element -- local preview that has not been uploaded
          <img src={photo.preview} alt="Your photo" className="max-h-40 rounded-lg" />
        )}
        <div className="flex flex-wrap gap-3">
          <label className={`${quietButton} cursor-pointer has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#087b84]`}>
            {photo ? "Change photo" : "Add a photo"}
            <input type="file" accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} className="sr-only" />
          </label>
          {photo && <button type="button" onClick={() => setPhoto(null)} className={quietButton}>Remove</button>}
        </div>
        <ErrorText id="photo-error">{errors.photo}</ErrorText>
      </div>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-[#e6ecee] pt-5">
        <button type="submit" className={`${primaryButton} w-full sm:w-auto`}>Review {kind.toLowerCase()}</button>
        <p className={hint}>You can check everything before it is sent.</p>
      </div>
    </form>
  );
}
