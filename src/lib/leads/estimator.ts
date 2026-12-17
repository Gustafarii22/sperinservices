import type { RateCard } from "./rates";

export type Category =
  | "eicr"
  | "consumer_unit"
  | "ev_socket"
  | "sockets"
  | "doorbell"
  | "lighting"
  | "extractor"
  | "cooker"
  | "fault"
  | "thermostat"
  | "general";

export type Estimate = {
  category: Category;
  kind: "fixed" | "range" | "assessment";
  low: number;
  high: number;
  lines: { label: string; amount: string }[];
  notes: string[];
  exclusions: string[];
  flags: string[];
  questions: string[];
  materials: "included" | "tbc";
  summary: string;
};

export function classify(text: string): Category {
  const t = text.toLowerCase();
  if (/\beicr\b|condition report|periodic inspection|landlord (electrical )?certificate|electrical safety certificate/.test(t)) return "eicr";
  if (/\bev\b|electric (car|vehicle)|car charg|charging (my|the|a)? ?car|ev charg/.test(t)) return "ev_socket";
  if (/consumer unit|fuse ?box|fuseboard|rcbo|distribution board/.test(t)) return "consumer_unit";
  if (/burnt|burned|scorch|short(?:ed|ing|s)?\b|sparking|tripping|flicker|electric shock|faulty|switch broke|broken switch/.test(t)) return "fault";
  if (/extractor|extraction fan/.test(t)) return "extractor";
  if (/\bcooker\b|\bhob\b|electric oven/.test(t)) return "cooker";
  if (/thermostat|heating control/.test(t)) return "thermostat";
  if (/doorbell|door bell|chime|ring (video|bell)/.test(t)) return "doorbell";
  if (/socket|plug point|power point|double socket/.test(t)) return "sockets";
  if (/light|downlight|spotlight|pendant|fitting/.test(t)) return "lighting";
  return "general";
}

/** Labour charge for N hours: £first hour, then £/hour (£ per half hour), 8h = day rate. */
export function labour(hours: number, r: RateCard): number {
  if (hours <= 0) return 0;
  const days = Math.floor(hours / 8);
  let rem = Math.round((hours - days * 8) * 2) / 2;
  let total = days * r.dayRate;
  if (rem > 0) {
    let part: number;
    if (days === 0) {
      part = r.firstHour;
      rem = Math.max(0, rem - 1);
    } else part = 0;
    const whole = Math.floor(rem);
    part += whole * r.furtherHour + (rem - whole > 0 ? r.furtherHalfHour : 0);
    total += Math.min(part, r.dayRate);
  }
  return total;
}

export function circuitCount(text: string): number | null {
  const m = text.toLowerCase().match(/(\d{1,2})(?:\s*(?:[-–]|to)\s*(\d{1,2}))?\s*(?:circuits?|ways?|way board)\b/);
  return m?.[1] ? Math.max(Number(m[1]), Number(m[2] ?? m[1])) : null;
}

export function outOfHours(text: string) {
  return /evening|after (6|7|8)\s?pm|weekend|saturday|sunday|bank holiday|out of hours/i.test(text);
}

const gbp = (n: number) => `£${n.toLocaleString("en-GB")}`;

export function estimate(input: { scope: string; jobTitle: string }, r: RateCard, travelFlag?: string | null): Estimate {
  const text = `${input.jobTitle}\n${input.scope}`;
  const category = classify(text);
  const notes: string[] = [];
  const exclusions: string[] = [];
  const flags: string[] = [];
  const questions: string[] = [];
  const lines: Estimate["lines"] = [];
  let kind: Estimate["kind"] = "range";
  let low = 0;
  let high = 0;
  let materials: Estimate["materials"] = "tbc";
  const vat = r.vatRegistered ? "plus VAT" : "no VAT added";

  switch (category) {
    case "eicr": {
      const c = circuitCount(text);
      materials = "included";
      if (c !== null && c <= 6) {
        kind = "fixed"; low = high = r.eicrUpTo6;
        lines.push({ label: "EICR up to 6 circuits", amount: gbp(r.eicrUpTo6) });
      } else if (c !== null && c <= 10) {
        kind = "fixed"; low = high = r.eicr7to10;
        lines.push({ label: "EICR 7–10 circuits", amount: gbp(r.eicr7to10) });
      } else {
        if (c !== null && c > 10) { kind = "assessment"; low = high = 0; } else { low = r.eicrUpTo6; high = r.eicr7to10; }
        lines.push({ label: "EICR up to 6 circuits", amount: gbp(r.eicrUpTo6) });
        lines.push({ label: "EICR 7–10 circuits", amount: gbp(r.eicr7to10) });
        if (c !== null && c > 10) flags.push("More than 10 circuits – price to confirm");
        else questions.push("Roughly how many circuits / ways are on the consumer unit? A photo of the board is ideal.");
      }
      notes.push("Includes testing and the written report.");
      exclusions.push("Remedial work found during testing is quoted separately.");
      break;
    }
    case "consumer_unit": {
      const c = circuitCount(text);
      materials = "included";
      if (c !== null && c <= 6) { kind = "fixed"; low = high = r.cuUpTo6; }
      else if (c !== null && c <= 10) { kind = "fixed"; low = high = r.cu7to10; }
      else { low = r.cuUpTo6; high = r.cu7to10; questions.push("How many circuits are on the existing board? Please send a photo of the fuse box with the cover on and the meter/supply area."); }
      lines.push({ label: "RCBO + SPD consumer unit, up to 6 circuits", amount: gbp(r.cuUpTo6) });
      lines.push({ label: "RCBO + SPD consumer unit, 7–10 circuits", amount: gbp(r.cu7to10) });
      if (c !== null && c > 10) { kind = "assessment"; low = high = 0; flags.push("Over 10 circuits: survey and individual quotation required"); }
      notes.push("Includes the unit, RCBOs, surge protection, installation, testing and certification.");
      exclusions.push("Faults found on existing circuits during testing (quoted before any extra work).");
      exclusions.push("Earthing / main bonding upgrades if required.");
      exclusions.push("Building Control notification fee, if applicable, confirmed at survey.");
      break;
    }
    case "ev_socket": {
      kind = "assessment";
      low = 0; high = 0;
      lines.push({ label: "Survey and installation price", amount: "To be confirmed after assessment" });
      lines.push({ label: "Materials (cable, outdoor socket, RCBO, fixings)", amount: "To confirm after photos" });
      notes.push("The existing supply, earthing, circuit protection and charging requirements must be assessed before specifying or pricing the installation.");
      questions.push("Please send photos of the fuse box, the meter, and where you'd like the socket outside.");
      questions.push("Roughly how far is the socket position from the fuse box?");
      exclusions.push("Consumer unit upgrade if the existing board has no spare way or RCD protection.");
      exclusions.push("Groundworks / trenching.");
      flags.push("Assessment needed before a firm price");
      break;
    }
    case "sockets": {
      const n = text.match(/(\d+)\s*(?:x\s*)?(?:new\s*)?(?:extra\s*)?(?:double\s*)?sockets?/i)?.[1];
      const count = Math.max(1,Number(n ?? 1));
      low = labour(Math.max(2,count), r); high = labour(Math.max(5,count*2), r);
      lines.push({ label: `Labour${n ? ` for ${n} socket(s)` : ""} (provisional)`, amount: `${gbp(low)}–${gbp(high)}` });
      lines.push({ label: "Materials (sockets, cable, back boxes)", amount: "To confirm" });
      notes.push("Range depends on whether sockets can be spurred from an existing circuit or need a new circuit.");
      questions.push("Are the walls solid brick or plasterboard, and is there an existing socket nearby?");
      questions.push("Will any appliances (washer, dryer, freezer) be on these sockets?");
      exclusions.push("Making good / decorating after chasing walls.");
      break;
    }
    case "doorbell": {
      low = labour(1, r); high = labour(2, r);
      lines.push({ label: "Labour (approx. 1–2 hours)", amount: `${gbp(low)}–${gbp(high)}` });
      lines.push({ label: "Doorbell / chime / transformer", amount: "Customer supplied, or confirmed before purchase" });
      notes.push("Includes fitting the doorbell, chime and a suitable power supply, and testing.");
      questions.push("Which doorbell model do you have (or would like)? Is there an existing wired bell?");
      exclusions.push("App / Wi-Fi setup issues beyond the doorbell itself.");
      break;
    }
    case "lighting": {
      const qty = Math.max(1, Number(text.match(/(\d+)\s*(?:x\s*)?(?:living room\s*)?(?:lights?|light fittings?|downlights?|pendants?)/i)?.[1] ?? 1));
      low = labour(Math.max(1,qty), r); high = labour(Math.max(2,qty*2), r);
      lines.push({ label: "Labour (existing wiring, provisional)", amount: `${gbp(low)}–${gbp(high)}` });
      lines.push({ label: "Fittings and materials", amount: "To confirm" });
      questions.push("Are the new fittings supplied, and are they replacing existing lights or requiring new wiring?");
      break;
    }
    case "extractor": {
      const replacement = /replac|existing|switch repair/i.test(text);
      low = labour(1,r); high = labour(replacement ? 2 : 4,r);
      lines.push({label:"Labour (provisional)",amount:`${gbp(low)}–${gbp(high)}`});
      lines.push({label:"Fan, isolator, switch or ducting",amount:"Agreed separately if required"});
      questions.push("Is there an existing fan and switch, or is new wiring/ducting needed? A photo of the existing fitting would help.");
      exclusions.push("New ducting, drilling and making good are not included until assessed.");
      break;
    }
    case "cooker": {
      const disconnect = /disconnect|disconnection/i.test(text) && !/install|connect new/i.test(text);
      low=labour(1,r); high=labour(disconnect ? 1 : 2,r);
      lines.push({label:disconnect?"Labour to disconnect safely":"Labour for connection to a suitable existing supply",amount:low===high?gbp(low):`${gbp(low)}–${gbp(high)}`});
      questions.push(disconnect?"Is it a freestanding cooker or built-in appliance?":"What is the appliance model/rating, and is there an existing cooker connection point? A photo would help.");
      exclusions.push("New cable/circuit, supply upgrades and additional parts are subject to assessment and quoted separately.");
      if (/new cable|need.*cable|with.*cable/i.test(text)) { kind="assessment"; low=high=0; flags.push("Cable and existing circuit suitability must be confirmed"); }
      break;
    }
    case "thermostat": {
      kind="assessment"; low=high=0;
      lines.push({label:"First hour of electrical assessment",amount:gbp(r.firstHour)});
      questions.push("Which boiler and thermostat models do you have, and are these replacing existing wired or wireless controls?");
      exclusions.push("Gas appliance work is not included; any compatibility or additional parts must be confirmed.");
      break;
    }
    case "fault": {
      kind="assessment"; low=high=0;
      lines.push({label:"Initial fault finding (first hour)",amount:gbp(r.firstHour)});
      lines.push({label:"Further fault finding",amount:`${gbp(r.furtherHour)} per hour`});
      notes.push("Do not continue using damaged, overheating or repeatedly tripping electrical equipment until it has been checked.");
      questions.push("Can you describe what happens, which circuit or equipment is affected, and whether any visible damage or burning is present?");
      exclusions.push("Repair and replacement parts are quoted separately after the cause is identified.");
      flags.push("Fault diagnosis required; no fixed repair price yet");
      break;
    }
    default: {
      kind = "assessment";
      low = r.firstHour; high = 0;
      lines.push({ label: "First hour", amount: gbp(r.firstHour) });
      lines.push({ label: "Each further hour", amount: `${gbp(r.furtherHour)} (${gbp(r.furtherHalfHour)} per half hour)` });
      lines.push({ label: "Full 8-hour day", amount: gbp(r.dayRate) });
      questions.push("Could you send a few photos and a little more detail so I can give an accurate price?");
      flags.push("Not enough detail to estimate");
    }
  }

  if (outOfHours(text)) flags.push("Evening/weekend requested – surcharge to confirm, not included");
  if (travelFlag) flags.push(travelFlag);
  notes.push(`Prices are ${vat}. Travel within ~${r.travelIncludedMinutes} minutes of ${r.baseOutward.split(" ")[0]} is included.`);

  const summary =
    kind === "assessment" ? (category === "fault" || category === "general" ? `${gbp(r.firstHour)} first hour – repair assessed separately` : "Assessment required – price to confirm")
    : kind === "fixed" ? `${gbp(low)} fixed price`
    : high > 0 ? `${gbp(low)}–${gbp(high)}${materials === "tbc" ? " + materials" : ""} (provisional)`
    : "Hourly rates – price after photos/assessment";

  return { category, kind, low, high, lines, notes, exclusions, flags, questions, materials, summary };
}