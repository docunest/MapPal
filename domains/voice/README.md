# Voice destination search (owner, 2026-12-23)

"Find a campsite near Ronda" said in the car → places on Car home's map. `POST /api/dock/voice` (dock token).

1. The unit writes the words out itself; **no sound is sent anywhere**. Only the text comes here.
2. DeepSeek works out what was meant (small recognisers mangle Spanish and Portuguese names) → a plan
   (`domain/plan.ts`): a named place, or kinds / a brand near here, the route, the destination or a town. Its reply is checked;
   unknown kinds are dropped. It never supplies places or coordinates itself.
3. Places come from OpenStreetMap: Nominatim (one request a second), and the monthly packs along the route.
4. What can't be checked (opening hours, prices, electricity) is said in `unchecked`, never guessed.

**What DeepSeek gets:** the words, the local time, the van's position rounded to ~1 km and the destination's name. This is the
owner's exception to the DeepSeek privacy rule (`docs/DATA-RULES.md`). Nothing about the family, no exact position, no saved places.
