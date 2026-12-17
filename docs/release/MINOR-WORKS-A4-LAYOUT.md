# Minor Works layout update

Reference: [IET BS 7671:2018+A4:2026 Appendix 6 MEIWC model](https://electrical.theiet.org/media/f0hlqxq1/bs7671_meiwc_a4.pdf), model page 2 and guidance page 3 (15 April 2026). The branded form uses its own wording and layout, not the IET logo.

| Model section | Reconciled output |
| --- | --- |
| A | Separate client, completion date, location/address (including any saved postcode), work description, departure amendment date and details, permitted exceptions, risk-assessment attachment and existing-installation comments. |
| B | Six model earthing options, Zdb at the distribution board supplying the final circuit, adequacy of the earthing conductor, bonding to water/gas/oil/structural steel/other, and other bonding details. A nonstandard saved earthing answer stays visible as text rather than being converted to a different option. |
| C | Separate device standard, type and rating/breaking-capacity slots as appropriate; AFDD and SPD standard and applicable rating/type are kept in separate cells. Appendix 4 reference-method note. |
| D | Separate protective-conductor, ring-continuity and insulation readings; polarity, maximum measured loop impedance, RCD disconnection at IΔn, and individual RCD/AFDD/SPD checks. Results are printed as saved, including nonnumeric entries. |
| E | Declaration amendment date, name, company, address, signature, position, and date. The optional declaration date override uses a new field without renaming the existing departure-amendment key; older records inherit their original amendment date in the declaration. Separate a typed signature from the signatory name; an explicitly approved signature image is displayed in the Minor Works signature cell. |
| Guidance | Appended recipient guidance includes the model's distinctions for existing circuits, record retention, RCD/AFDD operation, SPD checks and warning notices, and a separately marked producer note. |

The Minor Works renderer measures labels, values and every row, preserving explicit newlines and carrying long rows onto numbered continuation pages. Blank and filled certificates use the same renderer and model fields. No changes to storage origin, storage keys, backup formats, migration code, application ID or signing configuration are needed.

Run `certificate-android/qa/minor-layout-fixtures.mjs` with Playwright against the served app and check its emitted PDFs using `certificate-android/qa/verify-minor-layout.py`. No customer data belongs in fixtures or Actions artifacts. Do not publish based on desktop PDF checks alone: the production-signed candidate must pass the real old-APK upgrade and recovery gate.
