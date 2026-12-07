export default {
  id: "demo", order: 1, title: "Insulin feedback", questions: ["Q1"], source: "General textbook knowledge", tag: "textbook",
  states: { knockout: { insulin: { opacity: 0.2 }, down: { opacity: 0.2 } } },
  steps: [
    { say: "**Blood glucose** rises after a meal.", show: ["blood"], tag: "textbook" },
    { say: "**Beta cells** sense the rise.", show: ["beta", "up"], flow: ["up"] },
    { say: "They release **insulin**, which lowers blood glucose.", show: ["down", "insulin"], flow: ["down"] },
    { predict: "No insulin is made. What happens to blood glucose?", terms: [["stays high", "rises"]],
      then: { say: "Without insulin, blood glucose **stays high**.", state: "knockout" } },
  ],
  prompts: [
    { id: "sensor", cue: "What senses blood glucose?", answer: "Beta cells sense it.", terms: [["beta cells", "beta cell"]] },
    { id: "signal", cue: { part: "insulin", ask: "What signal is this?" }, answer: "Insulin", terms: [["insulin"]] },
    { id: "effect", cue: "What does insulin do?", answer: "It lowers blood glucose.", terms: [["lowers"], ["glucose"]] },
  ],
  discuss: [
    { id: "q1", ask: "Explain how insulin keeps blood glucose steady.",
      guide: ["what senses the change", "the signal and what it does", "what kind of loop this is"],
      points: [
        { text: "Beta cells sense a rise in blood glucose.", terms: [["beta cells"], ["rise"]] },
        { text: "Insulin lowers blood glucose: a negative feedback loop.", terms: [["insulin"], ["negative feedback"]] },
      ] },
  ],
};
