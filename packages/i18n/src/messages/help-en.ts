/**
 * Explanations behind the "i" button of each section, and the glossary of terms. Terms are
 * labelled in English in every language (km, bpm, AeT, VO2max…); only the explanation is
 * translated. Paragraphs are separated by an empty line.
 */
export const helpEn = {
  "help.open": "What is this: {title}",

  // --- Athlete -------------------------------------------------------------------------------
  "help.readiness":
    "How ready you are to train today, 0–100. ActiveN computes it only from measured data: last night's sleep, this morning's resting heart rate and HRV against your own baseline, and your training load of the last 7 days against the last 28.\n\nOne very poor factor (for example a 4-hour night) caps the score, so a good load never hides a bad night. When your watch did not send sleep or HRV, the score uses what there is and says what is missing.",
  "help.weather":
    "The forecast for today where you train, from Open-Meteo. The place comes from your watch's last activity; change it with the edit button. The hours around your planned session are highlighted.",
  "help.briefing":
    "The morning briefing: today's session with a short tip based on your sleep, resting heart rate and HRV. In Profile › Notifications you can also get it by email at a time you choose.",
  "help.week":
    "This week, Monday to today: sessions done of planned, distance done / planned, and time done / planned. Open it for the day by day view.",
  "help.goal":
    'Your goal in words, for example "marathon in 3:30" or "HM 1:45", with the race date. From the target time ActiveN finds your VDOT (Jack Daniels\' running formula) and computes your training paces and predicted race times.\n\nNamed paces in the plan ("M pace", "T pace", "5K pace") then show your own numbers. The athlete and the coach can both change the goal.',
  "help.plan":
    "The planned sessions and what was done. Each day shows the plan in one short line and, below it, the activity that matched it. Open a day for the full workout, the coach's notes and the activity.\n\nA session counts as done when an activity of the same sport is on the same day. Rest days are grey.",
  "help.workout":
    'The workout is read from the description: warm-up, intervals, recoveries and cool-down. The bar shows each step in its heart-rate zone colour, as long as its time. Distance and time are computed (≈ where a pace had to be assumed) and saved as planned.\n\nEvery step shows its pace and its heart-rate range from the athlete\'s zones. Fix a step directly, or choose "No structure" to keep only the text.',
  "help.planImport":
    'Add many sessions at once: paste a plan or upload a text file (days, dates, "Day 3", "Week 2" are recognised), or type a week in the table. Every day is reviewed before it is saved; for a day that already has a session you choose Replace, Add alongside or Skip.',
  "help.activities":
    "All your activities from every connected source, each session once even when several devices recorded it. Filter by sport, period and duration; the list is in pages of 10.",
  "help.activity":
    "The activity's details: summary, laps, time in heart-rate zones, map and the source it came from. When it matched a planned session, the plan and what was done are compared.",
  "help.compare":
    "Up to five activities of the same kind side by side: the activities on the left, the parameters across the top. Pace for runs and walks, speed for rides; time is moving time when the watch has it. The best value of each column is highlighted.\n\nOn a phone, turn it sideways to see all the columns.",
  "help.checkin":
    "How hard the session felt (RPE 1–10), how you felt, and a comment for your coach. When your watch records RPE it is taken from the watch and you can still change it here.",
  "help.import":
    "Upload FIT, GPX or TCX files straight from your watch when its app does not send them. The same file twice, or the same session in another format, is recognised and not saved again.",
  "help.progress":
    "The last 4 weeks of running against the 4 weeks before: count, distance, time, average pace and heart rate, longest run. Below: weekly distance and training load, and the mix of activities.",
  "help.myCoach":
    "Your coach and what they can see. You choose what you share (activities, sleep and recovery, comments) and can change it or end the cooperation at any time; changes apply immediately. Strava data is never shared with a coach.",

  // --- Profile -------------------------------------------------------------------------------
  "help.profileName": "The name your coach and athletes see.",
  "help.roles":
    "Athlete: you train and follow a plan. Coach: you invite athletes and plan for them. You can have both; at least one must stay on.",
  "help.signIn":
    "The ways you sign in: Google, Apple or a link sent by email. There are no passwords to steal.",
  "help.devices":
    'Where you are signed in now. If you see a device you do not recognise, use "Sign out other devices".',
  "help.security":
    'Passkeys are the strongest sign-in that exists today: they cannot be phished, and only a public key is stored on the server. With "Two-step sign-in" every sign-in also asks for a passkey. Sensitive changes ask you to confirm with a passkey again.',
  "help.language":
    "The app's language and units (metric or imperial). Units and abbreviations (km, bpm, AeT…) stay as in English in every language, as on the watch.",
  "help.planning":
    "Automatic suggestions: while you write a workout, its steps are read from the description and shown below it.",
  "help.notifications":
    "The morning email with today's session and readiness, at the time you choose in your time zone.",
  "help.sources":
    "The apps and files your data comes from. When several sources recorded the same session, it is shown once: the source higher in the order is used, and empty fields are filled from the others. Change the order with the arrows.",
  "help.hrZones":
    "Five heart-rate zones, each in its own color, on one scale from resting to maximum heart rate. “From an app”: the zones of your watch's app (by source order, or one app); without them, % of maximum heart rate as Garmin does. “My own”: enter them the Garmin way — in bpm or as % of max HR, %HRR or %LTHR.\n\nMax HR and resting heart rate come from the watch, and you can change them. Planned steps, time in zones and your coach's analyses use these zones.",

  // --- Coach ---------------------------------------------------------------------------------
  "help.coachAttention":
    "Athletes who need you first: a missed or very hard session, low readiness, a jump in training load or a long run much longer than usual. Athletes without signals are listed below.",
  "help.coachPlanner":
    "Plan for one athlete: add a session, import a plan, or open a day to change it. Named paces use the athlete's goal, and steps show their heart-rate range from the athlete's zones.",
  "help.messages": "All conversations with your athletes, by session and in general.",
  "help.teamInsights":
    "What to do this week, most important first: athletes with too high a load or a spike, a race coming up (taper), fatigue, too many hard sessions, a plan not followed, or no activity.",
  "help.teamRaces":
    "Goals with a race date in the next 6 months and the phase each athlete is in: base, build (up to 16 weeks), specific (up to 6 weeks) and taper (last 2 weeks, volume down 40–60 %).",
  "help.teamVolume":
    "The team's distance per week, last 12 weeks; the current week up to today. Only athletes who share their activities are counted.",
  "help.teamPlan": "Planned and completed sessions per week for the whole team.",
  "help.teamSport": "Time per sport in the last 28 days.",
  "help.teamIntensity":
    "Sessions by perceived effort (RPE) in the last 28 days. Endurance athletes do best with about 80 % easy and 20 % hard sessions (polarized training).",
  "help.teamLoad":
    "Each athlete's acute:chronic workload ratio: the last 7 days against the average week of the last 28. 0.8–1.3 is the safe range; above 1.5 the injury risk rises.",
  "help.teamForm":
    "Form = fitness − fatigue (the Performance Management Chart). Fitness is the 42-day average of daily load, fatigue the 7-day one. Productive training is usually −30 to −10; before a race athletes should be fresh (+5 to +25).",
  "help.teamRhythm":
    "When the team trains: sessions by weekday and time of day in the last 28 days. Darker means more sessions.",
  "help.teamCompliance": "How much of the plan each athlete completed in the last 28 days.",
  "help.teamLeaders": "Distance per athlete over the last 4 full weeks.",
  "help.teamTable":
    "Every athlete in one table: plan completed, this week, 4 weeks, trend, ACWR, form and the next race. Sort by any column.",
  "help.athleteOverview":
    "Each athlete at a glance: the last 7 days (planned and done), plan completed in 28 days, volume, load ratio, form, effort and signals. Open an athlete for details.",
  "help.aaWeekly": "Distance and time per week, last 12 weeks, against the plan.",
  "help.aaFitness":
    "Fitness (42-day load average), fatigue (7-day) and form (their difference), last 12 weeks. Load is the watch's Training Load when there is one, otherwise minutes × RPE / 3.",
  "help.aaEffort":
    "Sessions in the last 28 days by RPE: easy (1–4), moderate (5–6) and hard (7+). The aim is about 80 % easy.",
  "help.aaSports": "Time and sessions per sport in the last 28 days.",
  "help.aaWellness":
    "Sleep score, HRV and resting heart rate of the last 14 days, when the athlete shares sleep and recovery.",
  "help.aaActivities": "The athlete's activities in the last 12 weeks; open one for its details.",

  // --- Platform (admin) ----------------------------------------------------------------------
  "help.admin":
    'Aggregate numbers for the whole platform, never personal data. Groups with fewer than 3 people are folded into "Other"; the region comes from the time zone in the profile.',
  "help.adminGrowth": "Total users at the end of each week.",
  "help.adminSignups": "New users per week, by role.",
  "help.adminActive":
    "People who did something in the week: signed in, synced, rated a session, planned, wrote or entered their morning data.",
  "help.adminEngagement":
    "The share of users who use each feature: a goal, the morning reminder, own heart-rate zones, rated sessions.",
  "help.adminCohorts":
    "Retention: of the people who signed up in a month, the share still active 1, 2 and 3 months later.",
  "help.adminRegions":
    "Users by continent and country, from the time zone in the profile; no location is stored.",
  "help.adminLocales": 'The language users chose, or "by device".',
  "help.adminRoles": "Athletes, coaches and people with both roles.",
  "help.adminProviders": "How users sign in. One person can have several.",
  "help.adminHealth":
    "Events received from the vendors in the last 7 days by status, and connections that report an error.",
  "help.adminCoaches": "Team sizes: coaches by number of active athletes, and the largest teams.",
  "help.adminActivity":
    "Activities per week and by sport, each session once even when several sources recorded it.",
  "help.adminSources": "Where the activities of the last 30 days came from, by vendor.",

  // --- Glossary (definitions; the term itself is shown in English) ----------------------------
  "term.zones": "Heart-rate zones 1 to 5, from very easy to maximal.",
  "term.bpm": "Beats per minute.",
  "term.maxHr": "Maximum heart rate. Measured is best; otherwise 220 − age.",
  "term.rhr": "Resting heart rate, measured in the morning or during sleep.",
  "term.hrv":
    "Heart-rate variability: the variation between beats, in ms. Higher than your usual means good recovery.",
  "term.aet":
    "Aerobic threshold: the top of easy. Below it you can train long; roughly the top of zone 2.",
  "term.ant":
    "Anaerobic threshold: the hardest effort you can hold for about an hour; roughly zone 4.",
  "term.lt2": "Second lactate threshold, another name for the anaerobic threshold.",
  "term.vo2max":
    "The most oxygen your body can use (ml/kg/min); zone 5 trains it with short, very hard intervals.",
  "term.rpe": "Rate of perceived exertion: how hard a session felt, 1 (very easy) to 10 (maximal).",
  "term.acwr": "Acute:chronic workload ratio: last 7 days against the average week of the last 28.",
  "term.ctl": "Fitness: average daily load of the last 42 days.",
  "term.atl": "Fatigue: average daily load of the last 7 days.",
  "term.tsb": "Form: fitness − fatigue. Negative while training hard, positive when rested.",
  "term.load":
    "Training Load: how much a session strained you (from the watch; otherwise minutes × RPE / 3).",
  "term.sleepScore": "The watch's rating of last night's sleep, 0–100.",
  "term.readiness":
    "Readiness to train, 1–100: 95+ prime, 75+ high, 50–74 moderate, 25–49 low, under 25 poor.",
  "term.trainingEffect":
    "Garmin's rating of a session's effect, 0–5: aerobic (endurance) and anaerobic (speed).",
  "term.vdot":
    "Jack Daniels' measure of running fitness, found from a race time; it gives every training pace.",
  "term.paceE": "Easy pace: easy runs, warm-up and recovery.",
  "term.paceM": "Marathon pace.",
  "term.paceHM": "Half-marathon pace.",
  "term.paceT": "Threshold pace: comfortably hard, about an hour's race effort.",
  "term.paceI": "Interval pace: about 3–5 minute repeats at VO2max effort.",
  "term.paceR": "Repetition pace: short, fast repeats for speed and form.",
  "term.pace5k": "The pace of your predicted 5 km and 10 km race.",
  "term.wu": "Warm-up.",
  "term.cd": "Cool-down.",
  "term.polarized": "About 80 % of sessions easy and 20 % hard (Seiler).",
  "term.taper":
    "The last 1–2 weeks before a race: less volume, the same intensity, to arrive fresh.",
  "term.files": "Activity file formats from watches and apps.",
  "term.passkey":
    "A sign-in key kept on your device and unlocked with your fingerprint, face or PIN.",
  "help.personal":
    "Name, date of birth, sex, height and weight. If a connected app (Polar, Garmin…) knows them, empty fields are filled in from it and marked with its name. Your own value always wins.\n\nHeight, weight and age are used for estimates (e.g. 220 − age for maximum heart rate) and by your coach.",
  "help.integrations":
    "The apps and watches your workouts come from. Open a tile to connect the app or make it the main source.\n\nThe main source comes first: if the same workout arrives from two sources it is shown once, from the main one, and the others fill in what is missing. FIT files from any watch can be imported by hand.",
  "help.appearance":
    "The app's color scheme on this and your other devices. “Auto” follows the device setting. “Sun” is a light scheme with very high contrast, larger numbers and stronger borders, for reading in sunlight.\n\nLanguage, units and time zone are here too.",
  "help.password":
    "A password lets you sign in with email and password, besides Google and the email link. Changing it needs the current one; other devices are signed out afterwards.\n\nIf the account has no password, you can set one right after signing in.",
  "term.hrr":
    "Heart-rate reserve: max HR − resting heart rate. %HRR zones (Karvonen) take resting heart rate into account.",
  "term.lthr":
    "Lactate-threshold heart rate: the highest heart rate you can hold for about 30–60 minutes. It comes from a test or the watch.",
  "help.adminRevenue":
    "MRR is the monthly revenue of all paid subscriptions (yearly ones divided by 12). Our share is all of Plan and 15 % (at least €3) of a coaching subscription.\n\nTrials do not count until they start paying. A canceled subscription counts until its paid period ends.",
  "term.mrr": "Monthly Recurring Revenue from subscriptions.",
  "term.arpu": "Average Revenue Per User: MRR divided by the paying athletes.",
  "term.churn": "Percent of those paying 30 days ago who canceled.",
  "term.ltv":
    "Lifetime Value: an estimate of what one athlete pays in total (ARPU ÷ monthly churn).",
} as const;
