import type { Estimate } from "./estimator";
import type { RateCard } from "./rates";
export function draftReply(lead: { customerName: string | null; jobTitle: string }, est: Estimate, r: RateCard): { subject: string; body: string } {
  const first = lead.customerName?.split(/\s+/)[0];
  const job = (lead.jobTitle || "your electrical work").replace(/[\r\n]+/g," ").trim();
  const lines = [first ? `Hi ${first},` : "Hi,", "", `Thanks for your HaMuch enquiry regarding ${job.charAt(0).toLowerCase()+job.slice(1).replace(/[.]$/,"")}.`];
  if(est.kind==="fixed") lines.push("",`Based on the details provided, the price is ${est.summary.replace(" fixed price","")}, subject to confirming the existing installation and scope.`);
  else if(est.kind==="range") lines.push("",`My provisional estimate is ${est.summary.replace(" (provisional)","")}, subject to confirming the scope and existing installation.`);
  else lines.push("","I can help assess this. I would need to confirm the details before quoting the completed work.");
  if(est.lines.length) lines.push("",...est.lines.map(x=>`• ${x.label}: ${x.amount}`));
  lines.push("",r.vatRegistered?"Prices exclude VAT unless stated otherwise.":"There is no VAT charged.");
  const notes=est.notes.filter(n=>!/prices are|travel within/i.test(n));if(notes.length) lines.push("",...notes);
  if(est.exclusions.length) lines.push("","Not included until agreed:",...est.exclusions.map(x=>`• ${x}`));
  if(est.flags.some(x=>/travel|outside/i.test(x))) lines.push("","Travel costs to your location will be confirmed before booking.");
  if(est.flags.some(x=>/evening|weekend/i.test(x))) lines.push("","Any out-of-hours charge will be agreed separately.");
  if(est.questions.length) lines.push("","To confirm the price, could you please let me know:",...est.questions.map(x=>`• ${x}`));
  lines.push("","Once I have those details, I can confirm the price and discuss availability.","","Kind regards,","Augustine Sperin","Sperin Services","07817 360 156","info@sperinservices.co.uk","sperinservices.co.uk");
  return {subject:`Re: ${job.slice(0,220)} – Sperin Services`,body:lines.join("\n")};
}
