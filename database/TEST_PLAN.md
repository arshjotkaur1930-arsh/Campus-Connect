# Campus Connect first-pass test plan (six requirement groups)

Run these checks after MySQL schema setup, `npm install`, `npm run seed:admin`, `npm run server`, and `npm run dev`.

## 1. Campus map selected marker
- Open Events, open an event with coordinates, click **View on campus map**.
- Expected: the chosen teardrop pin turns red and receives a subtle highlight; other pins stay blue.
- Choose a different event and repeat; the new pin becomes red.

## 2. Persistent database records and event registration
- Sign up with a test student account; refresh and sign in again.
- Register for a published event. Confirm the event registration count increases.
- Restart the API and refresh; registration should still be present.
- Try registering twice; the second request should be rejected.
- Try two test accounts registering for the last available seat at nearly the same time; capacity must not be exceeded.
- As Super Admin, create/edit an event. Verify the event page shows the database record after refresh.
- Cancel an event; it should remain visible as cancelled and registered students should receive a notification.

## 3. Live statistics
- Sign in as Super Admin and open Admin. Compare Students, Active Clubs, Live Events, Upcoming Events and Registrations with MySQL table counts.
- Add a student, activate a club or create/publish an event; wait up to 15 seconds and refresh.
- Expected: counts update from actual database rows, never a hardcoded baseline.

## 4. Contact Support
- Open Help Center → Contact Support.
- Attempt submit with Roll Number, Branch or Semester empty; browser validation must stop it.
- Submit a valid test ticket; record the displayed ticket code.
- In Admin, search by name, roll number or email; open the eye-icon popup and export that student's CSV.
- Change the ticket status; refresh and verify the status persists.
- Stop MySQL/API and try another submission; the form must show an error, not a false success message.

## 5. Club President dashboard and authorization
- Create a test student account; sign in as Super Admin and approve/activate a club if needed.
- Assign the student directly as president, then sign in as that student. `/club-admin` should show only assigned clubs.
- Create an event and announcement. They should be pending approval; students should not see them as published until Super Admin approval.
- Submit an election result as a student, approve it as Super Admin, and assign the candidate using the election method.
- Security check: with the club-admin token, call a club event/membership endpoint for a different club ID. Expected HTTP 403.
- Reassign the presidency; the former president should lose access to that club, while history and old registrations remain.

## 6. Announcements and notifications
- Publish a campus announcement from Super Admin. It should appear on Home and student Dashboard.
- Submit a club announcement from the club president. It should remain pending until approved.
- Approve it; it should appear in the club announcement browser and relevant member dashboard.
- Update an event date/venue as Super Admin. Registered students should receive a saved notification and the event page should show the current values.
- Cancel an event; its public event card/details should clearly show **Cancelled**, and registration must be unavailable.
- Mark a notification read; refresh and verify the read status persists.

## Current test environment note
The implementation environment could run Node syntax checks but could not install npm dependencies or connect to a local MySQL instance. The test plan therefore must be completed on the user's Windows machine before treating the integration as verified.
