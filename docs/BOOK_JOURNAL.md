# Book Journal v1
Additive feature based on the Library in main at 763276c6101732bb1005fe541cccdcc9163f07b4.

## Entry and content
- Library's Book Journal button opens the journal bookshelf; individual cards open the linked page. Bullet Journal > Collections > Books also links to the bookshelf. Existing tracker IDs, notes, cover metadata and logs remain untouched.
- Quality ratings (0.5–5), optional intensity scales (0–5, including zero), genre/trope tags, ten optional guided/free reflection fields, multiple dated reading notes and quote entries with page/chapter/volume/location, cross-book quote view, four paper styles and a drag/keyboard-adjustable decoration layer, plus yearly Wrapped.
- Wrapped reflects retained Library logs (currently limited to 1200) and the existing finished dates; it does not invent full historical counts or reconstruct rereads.
- Decoration assets: free existing ink paperclip, original CSS washi tape, simple type/emoji decorations. The unapproved Sakura Atelier pilot is not used. No new Talent purchases or gates.
- Entries remain in the journal archive when a tracker item is removed; the snapshot is display metadata only, not a second tracker. No automatic creation of books or reading logs.

## Rewards
One explicit save can earn each of six lifetime writing milestones (50, 150, 300, 600, 1000, 2000 characters: 3/5/7/10/10/15 Character XP, Knowledge Realm XP and Coins). Ratings milestones: overall +2, 3 quality ratings +3, 6 +5. Reflection variety (3 and 6 fields with at least 50 characters) +4/+6, final review at least 50 characters +5. Maximum 75 XP and Coins per existing book ID. Writing Skill XP total 25 Language & Expression; distinct rating milestones total 6 Learning & Inquiry. Reflection breadth/final bonuses derive from writing effort and do not pay Skill XP again. No Story Energy or talent/gift multipliers on these supplemental milestones. Reading and book-finish paths unchanged.

Writing counts trimmed Unicode code points with whitespace normalized, excludes separate saved quote text and exact duplicate fields; cannot verify originality of arbitrarily pasted text. No penalty for deleting or editing, no deadlines, no reward for navigating, tagging or decorating. Reward labels never contain private journal text.

## Storage and QA
- `bookJournalV1.entries[]` is part of the existing main save / full export / cloud snapshot. Stable `bookId` references the Library; receipts are persisted with the writing and canonical award ledger, with ledger fallback when an existing reward receipt is absent. Skill derivation uses positive receipts even when the rolling reward ledger ages out (subject to existing overall Skill event history limits). Existing snapshot conflict/recovery behavior retained; conflict summary now counts journals.
- Explicit Save is necessary. A failed local write leaves the in-memory data and receipts for retry and uses existing main-save recovery; a replaced root or changed record stops the old draft from silently overwriting it. Existing cloud conflict UI remains the authority; separate offline device snapshots are not automatically merged.
- Node synthetic test: `node tests/test_book_journal.cjs`; reading regression: `node tests/test_reading_library.cjs`; browser: `python -m unittest discover -s tests -p test_book_journal_browser.py -v` (Playwright Chromium). Tests use synthetic data only. Browser tests do not represent physical iPhone/Safari or authenticated Firebase verification.
