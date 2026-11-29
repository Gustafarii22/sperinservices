import type { Estimate } from "./estimator";
import type { RateCard } from "./rates";

export function draftReply(
  lead: { customerName: string | null; jobTitle: string; scope?: string },
  est: Estimate,
  r: RateCard,
): { subject: string; body: string } {
  const first = lead.customerName?.split(/\s+/)[0];
  const greet = first ? `Hi ${first},` : "Hi,";
  const job = lead.jobTitle || "your electrical job";
  const parts: string[] = [greet, "", `Thanks for your enquiry on HaMuch about ${job.toLowerCase()}.`];

  const request = [lead.jobTitle, lead.scope].filter(Boolean).join(" ");
  const questions: string[] = [];
  if (/\b(?:lights?|lighting|pendants?|chandeliers?|downlights?|spotlights?)\b/i.test(request)) {
    if (/\b(?:flicker(?:s|ing)?|tripping|stopped working|won't turn on)\b/i.test(request)) {
      questions.push("Does it affect just the one light or others on the same switch? Could you send a photo of the fitting so I can see what’s there?");
    } else {
      questions.push("Could you send a photo of the existing light, or the proposed position if it’s a new point, and a photo or link to the fitting you’d like installed?");
    }
  }
  if (/\b(?:cookers?|ovens?|hobs?)\b/i.test(request) && !/\bcooker hood\b/i.test(request)) {
    questions.push("Could you send a photo showing the make and model of the appliance, or a product link, along with a clear photo of the front of your fuse board showing the breaker labels? Please leave all covers in place.");
    if (!/\b(?:cooker switch|isolator)\b/i.test(request)) questions.push("Is there already a cooker switch near the appliance position?");
  }
  if (/\bextractor fans?\b|\bcooker hoods?\b/i.test(request)) {
    questions.push("Could you send a photo of where the extractor will go and the model you’ve chosen? Is there an existing duct to outside?");
  }
  if (questions.length) {
    if (["sockets", "doorbell", "consumer_unit", "eicr", "ev_socket"].includes(est.category)) questions.push(...est.questions);
    parts.push("", ...questions, "", "Once I’ve seen those details I can confirm the next step and price.", "", "Kind regards,", r.ownerSignature);
    return { subject: `Re: ${job} – Sperin Services`, body: parts.join("\n") };
  }

  if (est.kind === "fixed") {
    parts.push("", `I can do this for ${est.summary.replace(" fixed price", "")} (fixed price, ${r.vatRegistered ? "plus VAT" : "no VAT"}).`);
  } else if (est.kind === "range" && est.high > 0) {
    parts.push("", `From what you've described, I'd expect this to be around ${est.summary.replace(" (provisional)", "")}. I'll confirm a fixed price once I've seen a couple of photos.`);
  } else {
    parts.push("", "To give you an accurate price rather than a guess, I'd need a little more information first.");
  }

  if (est.notes.length) parts.push("", ...est.notes.slice(0, 2));
  if (est.exclusions.length) parts.push("", "Not included: " + est.exclusions.join(" "));
  if (est.questions.length) parts.push("", ...est.questions.map((q) => `• ${q}`));
  if (est.flags.some((f) => /evening|weekend/i.test(f))) parts.push("", "Evening and weekend work is possible at a different rate, which I'll confirm with you.");
  parts.push("", "I'm fully qualified and all work is tested and certified. Happy to answer any questions.", "", "Kind regards,", r.ownerSignature);

  return { subject: `Re: ${job} – quote from Sperin Services`, body: parts.join("\n") };
}
