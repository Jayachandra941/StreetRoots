# Phase 6 manual test sheet

Run date ______ · Build ______ · Test environment ______ · Platform ______

Use a fresh copy of this sheet for each run. Tick a box only after observing the expected result. Record failures and blocked steps at the end. Keep Phase 7 on hold while any required check is outstanding.

## 1. Isolate the test

**Keep production read-only.** In your existing administrator session, check **Profile → Moderation → Users → Admin**. Find your own handle and open **Account history**. Look for **Staff role change · user** with the reason **Database role set to admin**. The target should match the ID on your user card. A SQL assignment can show **Database operator**. Do not rerun the assignment.

For every step below, use a dedicated local Supabase stack or staging project with the Phase 6 schema and synthetic data. A local Expo URL alone does not identify the database.

- [ ] Follow [Configure Supabase](../README.md#configure-supabase) in an isolated app copy with its own environment. Keep your production configuration intact. Use the test URL and publishable key. Restart Expo and check the host of an app data request in the browser's Network panel. Stop if it points to production or you cannot confirm the target. Keep headers and tokens private. Any new remote migration requires separate approval.
- [ ] Use four distinct, confirmed test accounts in separate browser profiles or devices. Complete onboarding in the same city. Use test mailboxes and generic images. Do not copy live profiles, chats or photos.

| Label | Example username | Role and purpose |
| --- | --- | --- |
| A | `p6_admin` | Test administrator for oversight and restricted decisions |
| M | `p6_mod` | Test moderator for evidence and first-line decisions |
| U | `p6_reader` | Regular member, reporter and message recipient |
| V | `p6_writer` | Regular author, community owner and target of account tests |

- [ ] Have the test database operator [assign A and M](moderation.md#assign-an-administrator-and-a-moderator-together) using their verified **test** UUIDs. Leave U and V unassigned. Keep A and M outside both communities and the private conversation. Use a fresh run label such as `P6-01` in every piece of content and reason. Use a different label and fresh items on repeat runs. A person report also needs a fresh reporter and subject pair if already submitted.

## 2. Check who can enter

- [ ] While signed out, open `/admin` on the test site. The dashboard must remain unavailable. Repeat in demo mode using a separate demo build.
- [ ] As U, check that Profile has no Moderation button. Open `/admin` directly, reload and try Back. Expect a redirect away and no staff data.
- [ ] As A and M, open **Profile → Moderation** and refresh the direct link. Check for **ADMINISTRATOR WORKSPACE** and **MODERATOR WORKSPACE** respectively. Neither account should have controls to change roles or moderate a staff account.
- [ ] Sign A out, then sign U in on the same browser profile. Try Back and the direct link again. No account directory, reports or history should remain visible. Restore the separate sessions.

## 3. Prepare the seven cases

1. As V, create two groups through **Community → Create**. Keep one open. For the other, use an invite-only test group with U already a member. If starting from scratch, create the second group open, let U join, then have the test operator change only that disposable group's `is_open` field to false in the test database. The app has no invitation flow. Verify the group ID and owner first. Refresh all sessions. U and V should see it, A and M should not.
2. As V, use **Create → Preview post → Publish post** for two city posts called **Keep** and **Remove**. Add a disposable photo to **Remove**. Publish **Members** to the private group. Comment on **Keep**. As U, reply to that comment and like **Remove** once.
3. As U, enable **Profile → Message discovery**. As V, open **Home → Messages → Start a new message**, find U and send exactly two messages. Send **Ordinary** as text and **Flagged** with a harmless photo. Keep **Ordinary** unreported.
4. As U, submit each report below once. First try a two-character reason and cancel a dialog. Neither should submit. For the real test submissions, use the run label followed by the case code as the reason. Keep private details out of reasons and notes.

| Code | What U reports | Where to tap |
| --- | --- | --- |
| K | Keep | **Report** on the post |
| R | Remove | **Report** on the post |
| C | V's comment under Keep | **Report comment** |
| P | V as a person | **Conversation options → Report this person** |
| M1 | Flagged | Flag icon beside the incoming photo message |
| G | Private group | **Report community** on its group page |
| G1 | Members | **Report** on that private post |

- [ ] As M, open **Reports → Pending** and search by the run label. Expect seven distinct cases. Verify each type and reason. Resubmitting the same item as U must not produce another case.
- [ ] As A, use **Refresh dashboard** on Overview. Check the first line in the totals table below. Check the growth chart against the test registration dates.

## 4. Review reports and moderate content

Use **Reports → Pending** as M. Check the case code before confirming any action. **Remove** permanently deletes content. **Resolve** closes the case and keeps the content. **Dismiss** closes it without action. Closing a case ends new access to evidence.

- [ ] **K** — Tap **Review evidence → Remove post → Cancel**. Confirm the post and case remain. With that review still open, have V edit and save the post. Try removal from the old review. Expect an evidence-changed error. Cancel, hide and reopen the evidence, check the edit, then **Resolve**. The edited post must remain. Evidence hides after 60 seconds. If it expires before V edits, reopen it and repeat with another edit.
- [ ] **R** — Review the photo and choose **Remove post**. Refresh U and V. The post and its like should disappear. Check that the report is **Resolved** and the evidence button is gone.
- [ ] **C** — Review and **Remove comment**. V's comment should disappear and U's reply should remain on **Keep**.
- [ ] **P** — Check the person report shows no conversation content or evidence button. **Dismiss** it. The message report should stay pending.
- [ ] **M1** — Review the flagged message. Only that message and its photo should appear. Verify A sees **Review evidence** under **Report history**. Choose **Remove message** as M. Refresh both chat participants and verify **Ordinary** remains. Check that the closed case cannot reopen the evidence.
- [ ] **G1** — As nonmembers, A and M should see a restricted case with no private post text or photo. **Dismiss** this test case. Leave **G** pending.

## 5. Manage communities

- [ ] As M, search **Communities** for the open group. Check that its details are visible and community suspension controls are absent. In **G → View community**, expect **Private community** with limited details. Neither staff account should see its actual name, city, description or private posts.
- [ ] As A, use **G → View community** and confirm the test group by ID. Cancel one suspension, then **Suspend community** with a test reason. The group should appear under **Suspended**. As U and V, refresh and confirm the private group and its posts are unavailable. Publishing to it, changing membership and posting announcements should be unavailable. The open group should remain accessible.
- [ ] As A, **Restore community**. Check that U's membership and V's private post return and both staff accounts remain outside. Use **Community history** to check both decisions. Return to **Reports** and **Resolve** G separately.

## 6. Manage the test author's account

- [ ] As M, open **Users**, search for V's username without the @ sign and check verification, join date, last sign-in, status and warning count. Confirm the target is the disposable regular account. Cancel a warning first. Then **Warn** with a test reason. Refresh V's Profile and check for **Account warning**. V should retain access.
- [ ] As M, **Suspend** V. Confirm V appears under **Suspended**. M should have no **Ban** or **Reactivate** actions. Refresh V and check for **Account suspended**. Posting, uploading, commenting and messaging must be unavailable. If a previously opened form remains visible, a submission must not succeed.
- [ ] As A, **Ban** V. On V's status screen tap **Check account status**. Expect **Account banned**. Verify the **Banned** filter. Signing in again must still lead to the restricted screen.
- [ ] As A, **Reactivate** V. Tap **Check account status** as V. Verify access returns and the notice clears. In **Users → Account history**, expect five entries for V in newest-first order. A reactivated and banned V. M suspended and warned V, and earlier dismissed the person report.

## 7. Verify totals, history and recovery

These are the expected values on an empty test project with exactly the activity above within seven UTC days. For a shared test environment use changes from the baseline. Engagement counts existing posts, comments, likes and messages. The like on **Remove** goes away with the post.

| Checkpoint | Active users | Active groups | Posts | Comments | Messages | Pending | Resolved | Dismissed | Engagement |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Seven reports submitted | 4 | 2 | 3 | 2 | 2 | 7 | 0 | 0 | 8 |
| Private group suspended, G pending | 4 | 1 | 2 | 1 | 1 | 1 | 4 | 2 | 4 |
| G closed, V suspended or banned | 3 | 2 | 2 | 1 | 1 | 0 | 5 | 2 | 4 |
| Group and V restored | 4 | 2 | 2 | 1 | 1 | 0 | 5 | 2 | 4 |

- [ ] Registered users should stay at four and total communities at two. Verify **Resolved** and **Dismissed** filters, recent activity and **History**. Search by staff handle, action or target ID. Each review and confirmed decision should have an actor, time and target. Cancellations and failed actions must have no successful decision entry. Opening evidence is logged even when removal is cancelled.
- [ ] Try an unmatched search, refresh a section offline and retry after reconnecting. Check keyboard handling, scrolling, confirmation dialogs, session restoration and role restrictions on web and installed iOS and Android builds.
- [ ] As the test operator, [revoke the test moderator role](moderation.md#assign-an-administrator-and-a-moderator-together) using only M's verified test UUID. Refresh M's app and verify the button disappears and `/admin` redirects away. As A, check the change in **History**.
- [ ] With no history filters, try **Next page** and **Previous page**. A clean run has 21 entries after revocation, including five evidence reviews and three removals. Additional reviews increase the total. Restore U's original discovery preference, review remaining temporary grants and sign out. Keep audit records intact.

### Record your results

| Check | Web | iOS | Android | Failure or blocker |
| --- | --- | --- | --- | --- |
| Access, account switch and revocation | Pending | Pending | Pending | |
| Reports, evidence and privacy | Pending | Pending | Pending | |
| Community suspension and restoration | Pending | Pending | Pending | |
| Account restrictions and restoration | Pending | Pending | Pending | |
| Analytics, history and error recovery | Pending | Pending | Pending | |

For any failure, record the case code, platform, acting role, expected result and actual result. Omit real user details, message text, credentials and signed links. Stop if a real account or unexpected private content appears. Retest failed or blocked checks before signing off Phase 6.
