// Labels and choices for the Launch sheet. Values match live__defaults() in the migration.

export const QUICK = ["questions", "order", "time_limit", "scoring", "leaderboard", "phone_results", "late_join"];

export const DEFAULTS = {
  questions: "all", random_n: 10, order: "quiz", time_limit: 20, ready_countdown: true, end_early: true,
  auto_advance: 0, scoring: "speed", streak: false, allow_change: false, leaderboard: "every", live_bars: false,
  phone_results: false, podium: 3, show_rank: true, show_image: true, show_explanation: "host", late_join: "always", late_join_until: 3,
  large_text: false, sound: true, player_limit: 500,
};

export const PRESETS = {
  default:   { label: "Standard", values: {} },
  classroom: { label: "Classroom", values: { time_limit: 30, show_explanation: "always", leaderboard: "every3" } },
  family:    { label: "Family night", values: { podium: 5 } },
  big:       { label: "Big event", values: { player_limit: 10000, late_join: "closed", large_text: true, live_bars: false } },
  practice:  { label: "Practice", values: { scoring: "none", time_limit: null, leaderboard: "never", show_explanation: "always" } },
};

// key → { label, group, type: 'select' | 'toggle' | 'number', options?: [[value, label]] }
export const FIELDS = {
  questions:        { label: "Questions to use", group: "Questions", type: "select", options: [["all", "All questions"], ["random", "A random set"]] },
  random_n:         { label: "How many (random set)", group: "Questions", type: "number", min: 1, max: 100 },
  order:            { label: "Question order", group: "Questions", type: "select", options: [["quiz", "As in the quiz"], ["shuffle", "Shuffled"]] },
  show_image:       { label: "Show question picture", group: "Questions", type: "toggle" },
  show_explanation: { label: "Explanation after reveal", group: "Questions", type: "select", options: [["host", "Host decides each time"], ["always", "Always"], ["never", "Never"]] },
  time_limit:       { label: "Time per question", group: "Timing", type: "select", options: [[10, "10 seconds"], [15, "15 seconds"], [20, "20 seconds"], [30, "30 seconds"], [45, "45 seconds"], [60, "60 seconds"], [90, "90 seconds"], [null, "No limit"]] },
  ready_countdown:  { label: "3-second get-ready countdown", group: "Timing", type: "toggle" },
  end_early:        { label: "Reveal when everyone has answered", group: "Timing", type: "toggle" },
  auto_advance:     { label: "Advance", group: "Timing", type: "select", options: [[0, "Manual"], [5, "Automatic after 5 s"], [10, "Automatic after 10 s"]] },
  scoring:          { label: "Scoring", group: "Scoring", type: "select", options: [["speed", "Speed (faster earns more)"], ["fixed", "Fixed (100 per correct)"], ["none", "No scoring"]] },
  streak:           { label: "Streak bonus", group: "Scoring", type: "toggle" },
  allow_change:     { label: "Change answer before time runs out", group: "Scoring", type: "toggle" },
  leaderboard:      { label: "Leaderboard", group: "Leaderboard and results", type: "select", options: [["every", "After every question"], ["every3", "Every 3 questions"], ["end", "Only at the end"], ["never", "Never"]] },
  live_bars:        { label: "Live answer bars during a question", group: "Leaderboard and results", type: "toggle" },
  phone_results:    { label: "Show results on participants' screens", group: "Leaderboard and results", type: "toggle" },
  podium:           { label: "Podium", group: "Leaderboard and results", type: "select", options: [[3, "Top 3"], [5, "Top 5"]] },
  show_rank:        { label: "Rank on players' phones", group: "Leaderboard and results", type: "toggle" },
  late_join:        { label: "Late joining", group: "Joining and players", type: "select", options: [["always", "Allowed throughout"], ["until", "Allowed until a question"], ["closed", "Closed at Start"]] },
  late_join_until:  { label: "Joining closes at question", group: "Joining and players", type: "number", min: 1, max: 100 },
  player_limit:     { label: "Player limit", group: "Joining and players", type: "number", min: 1, max: 10000 },
  large_text:       { label: "Large text on the big screen", group: "Look and sound", type: "toggle" },
  sound:            { label: "Sound effects", group: "Look and sound", type: "toggle" },
};

export const GROUPS = ["Questions", "Timing", "Scoring", "Leaderboard and results", "Joining and players", "Look and sound"];
