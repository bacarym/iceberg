"use client";

import type { Phase } from "@/types";

/**
 * Conversation Engine - Gems-style Qualification
 *
 * IDEATION = MODE QUALIFICATION
 * - Questions ONE BY ONE
 * - Stay on problem/user/context (no features)
 * - Dig deeper if vague
 * - Summary with 🎯❗💡📊
 * - Wait for explicit confirmation
 *
 * RESEARCH = MODE ANALYSE
 * - Reddit/Web research (when APIs integrated)
 * - Evaluate findings
 * - Present validation strength
 *
 * SOLUTION = DOCUMENT
 * - Capture insights
 * - Generate final document
 */

export type ConversationStep =
  // Ideation - Qualification (one question at a time)
  | "ideation_welcome"
  | "ideation_describe_idea"
  | "ideation_problem_focus"
  | "ideation_identify_audience"
  | "ideation_market_context"
  | "ideation_summary"
  | "ideation_confirmed"
  // Research - Analysis
  | "research_start"
  | "research_in_progress"
  | "research_communities"
  | "research_competitors"
  | "research_validation"
  | "research_complete"
  // Solution - Document
  | "solution_start"
  | "solution_key_insight"
  | "solution_opportunity"
  | "solution_next_steps"
  | "solution_complete";

export interface ConversationState {
  phase: Phase;
  step: ConversationStep;
  collectedData: Record<string, string>;
  qualificationComplete: boolean;
}

export function getInitialState(phase: Phase): ConversationState {
  const stepMap: Record<Phase, ConversationStep> = {
    ideation: "ideation_welcome",
    research: "research_start",
    solution: "solution_start",
  };

  return {
    phase,
    step: stepMap[phase],
    collectedData: {},
    qualificationComplete: false,
  };
}

function isVagueResponse(response: string): boolean {
  const normalized = response.trim().toLowerCase();
  const allowList = ["discover", "explore", "exploration"];
  if (allowList.includes(normalized)) return false;

  const vaguePatterns = [
    /^(des gens|people|users|utilisateurs)$/i,
    /^(tout le monde|everyone|anybody)$/i,
    /^(je sais pas|i don't know|idk|dunno)$/i,
    /^.{1,10}$/, // Very short responses
  ];

  return vaguePatterns.some((pattern) => pattern.test(response.trim()));
}

function isConfirmation(response: string): boolean {
  const confirmPatterns = [
    /^(oui|yes|yep|yeah|yup|correct|exactement|exactly|c'est ça|that's it|that's right|parfait|perfect|ok|okay|good|bien|d'accord|agreed)$/i,
    /(oui|yes|correct|exactement|exactly|c'est ça|that's it|parfait|perfect)/i,
  ];

  return confirmPatterns.some((pattern) => pattern.test(response.trim().toLowerCase()));
}

export function getNextResponse(
  state: ConversationState,
  userMessage?: string
): { response: string; nextStep: ConversationStep; dataKey?: string } {
  const { step, collectedData } = state;

  // ============================================
  // IDEATION PHASE - MODE QUALIFICATION
  // One question at a time, no features asked
  // ============================================

  switch (step) {
    case "ideation_welcome":
      return {
        response: `Thanks! I'm here to validate the real problems behind your idea.\n\nAre you **exploring opportunities** or do you already have a **concept in mind**?`,
        nextStep: "ideation_describe_idea",
      };

    case "ideation_describe_idea":
      if (userMessage && isVagueResponse(userMessage)) {
        return {
          response: `Quick check: are you exploring opportunities, or do you already have a concept?`,
          nextStep: "ideation_describe_idea",
        };
      }

      return {
        response: `Got it.\n\nHave you spotted a **specific frustration** already, or do you want to **discover the problems** first? If you have one in mind, describe it in a sentence. If not, just say "discover".`,
        nextStep: "ideation_problem_focus",
        dataKey: "ideaStage",
      };

    case "ideation_problem_focus":
      if (userMessage && isVagueResponse(userMessage)) {
        return {
          response: `Tell me in one line if you already see a frustration, or say "discover" if you're exploring.`,
          nextStep: "ideation_problem_focus",
        };
      }

      return {
        response: `Understood.\n\n**Who exactly do you want to learn from?**\n\nPick a precise profile (e.g., "regular sports bettors", "first-time founders", "freelance designers struggling to find clients").`,
        nextStep: "ideation_identify_audience",
        dataKey: "problemFocus",
      };

    case "ideation_identify_audience":
      if (userMessage && isVagueResponse(userMessage)) {
        return {
          response: `Be specific on the audience. Example: "regular bettors who lose often" or "new freelancers with no inbound leads".\n\nWho exactly are we focusing on?`,
          nextStep: "ideation_identify_audience",
        };
      }

      return {
        response: `Great. To target the right communities:\n\n**Which market are we focusing on?**\n- B2B or B2C?\n- Geography/language (US, Europe, international)?`,
        nextStep: "ideation_market_context",
        dataKey: "targetAudience",
      };

    case "ideation_market_context": {
      const audience = collectedData.targetAudience || "your target audience";
      const problem = collectedData.problemFocus || "to discover (no problem stated yet)";
      const stage = collectedData.ideaStage || "exploring";
      const market = userMessage || "market not specified";

      return {
        response: `Parfait, je récapitule :\n\n🎯 **Cible** : ${audience}\n\n❗ **Problème** : ${problem}\n\n💡 **Statut** : ${stage}\n\n📊 **Contexte** : ${market}\n\nC'est bien ça ? Si oui, je passe à la validation (communautés & problèmes réels).`,
        nextStep: "ideation_summary",
        dataKey: "marketContext",
      };
    }

    case "ideation_summary": {
      if (!userMessage) {
        return {
          response: `Dis-moi si le récap est correct, ou ce que je dois ajuster.`,
          nextStep: "ideation_summary",
        };
      }

      if (isConfirmation(userMessage)) {
        return {
          response: `Excellent ! Qualification terminée.\n\nProchaine étape :\n1️⃣ **Validate** — Trouver des preuves (Reddit, forums)\n2️⃣ **Analyze** — Évaluer taille marché / compétition\n3️⃣ **Document** — Capturer les insights\n\nClique sur **"Validate"** pour lancer la recherche, ou donne-moi une autre idée à explorer.`,
          nextStep: "ideation_confirmed",
        };
      }

      return {
        response: `Ok, qu'est-ce que je dois corriger dans le récap ?`,
        nextStep: "ideation_market_context",
      };
    }

    case "ideation_confirmed":
      if (
        userMessage?.toLowerCase().includes("another") ||
        userMessage?.toLowerCase().includes("autre") ||
        userMessage?.toLowerCase().includes("different") ||
        userMessage?.toLowerCase().includes("new idea")
      ) {
        return {
          response: `Ok, explorons une autre idée.\n\nQuel autre problème ou opportunité veux-tu tester ?`,
          nextStep: "ideation_describe_idea",
        };
      }

      return {
        response: `Qualification ok ✅\n\n**Next:** clique sur **"Validate"** pour lancer la recherche, ou partage une nouvelle idée si besoin.`,
        nextStep: "ideation_confirmed",
      };

    // ============================================
    // RESEARCH PHASE - MODE ANALYSE
    // ============================================

    case "research_start": {
      const audience = collectedData.targetAudience || "your target audience";
      const problem = collectedData.problemFocus || collectedData.mainProblem || "the problem to discover";

      return {
        response: `Time to validate with real evidence.\n\n**Qualified idea:**\n- 🎯 Target: ${audience}\n- ❗ Problem: ${problem}\n\nI'll look for proof that this is real, painful, and underserved.\n\n**Where does this audience hang out online?** (Subreddits, forums, Discord, FB groups, Twitter...)`,
        nextStep: "research_communities",
      };
    }

    case "research_communities":
      return {
        response: `Great leads. I'll dig into those communities for problem signals.\n\n**Any competitors or existing solutions you've seen?**\nApps, services, or workarounds people use today?`,
        nextStep: "research_competitors",
        dataKey: "communities",
      };

    case "research_competitors":
      return {
        response: `Competition noted.\n\n**How strong does the validation feel so far?**\n- 🟢 Strong\n- 🟡 Medium\n- 🔴 Weak`,
        nextStep: "research_validation",
        dataKey: "competitors",
      };

    case "research_validation": {
      const validationLevel = userMessage?.toLowerCase().includes("strong")
        ? "strong"
        : userMessage?.toLowerCase().includes("medium")
        ? "medium"
        : "weak";

      const recommendation =
        validationLevel === "strong"
          ? "Promising! Move forward with confidence."
          : validationLevel === "medium"
          ? "Potential is there. Talk to 5-10 users to strengthen validation."
          : "Evidence is thin. Invest more time in discovery before building.";

      return {
        response: `**Validation Assessment: ${validationLevel.toUpperCase()}**\n\n${recommendation}\n\n**Research Summary:**\n- Communities: ${collectedData.communities || "Identified"}\n- Competitors: ${collectedData.competitors || "Analyzed"}\n- Validation: ${validationLevel}\n\nClick **"Document"** to capture findings, or continue researching.`,
        nextStep: "research_complete",
        dataKey: "validationLevel",
      };
    }

    case "research_complete":
      return {
        response: `Research phase complete! Click **"Document"** to capture your discovery report.`,
        nextStep: "research_complete",
      };

    // ============================================
    // SOLUTION PHASE - DOCUMENT
    // ============================================

    case "solution_start":
      return {
        response: `Let's document what you've learned.\n\n**What's the #1 thing you learned about this problem?**`,
        nextStep: "solution_key_insight",
      };

    case "solution_key_insight":
      return {
        response: `Key insight captured: *"${userMessage}"*\n\n**What opportunity do you see based on your research?**`,
        nextStep: "solution_opportunity",
        dataKey: "keyInsight",
      };

    case "solution_opportunity":
      return {
        response: `Opportunity noted.\n\n**What's your recommended next step?** (e.g., talk to 5 users, landing page test, prototype)`,
        nextStep: "solution_next_steps",
        dataKey: "opportunity",
      };

    case "solution_next_steps": {
      const {
        targetAudience,
        problemFocus,
        mainProblem,
        productDescription,
        marketContext,
        communities,
        competitors,
        validationLevel,
        keyInsight,
        opportunity,
      } = collectedData;

      return {
        response: `## 📄 Problem Discovery Document\n\n---\n\n### The Problem\n**Target Audience:** ${targetAudience || "—"}\n\n**Core Problem:** ${problemFocus || mainProblem || "—"}\n\n**Market Context:** ${marketContext || "—"}\n\n---\n\n### Validation\n**Communities Researched:** ${communities || "—"}\n\n**Competitors Found:** ${competitors || "—"}\n\n**Validation Strength:** ${validationLevel?.toUpperCase() || "—"}\n\n---\n\n### Insights\n**Key Learning:** ${keyInsight || "—"}\n\n**Opportunity:** ${opportunity || "—"}\n\n**Recommended Next Step:** ${userMessage || "—"}\n\n---\n\n### Solution Concept\n${productDescription || "To be defined after validation"}\n\n---\n\n🎉 **Your discovery document is complete!**\n\nExport it using the panel on the right, or continue refining.`,
        nextStep: "solution_complete",
        dataKey: "nextSteps",
      };
    }

    case "solution_complete":
      return {
        response: `Your Problem Discovery Document is ready! Use the **Export** button to save or share it.\n\nWant to explore another idea? Just tell me.`,
        nextStep: "solution_complete",
      };

    default:
      return {
        response: "I didn't catch that. Could you rephrase?",
        nextStep: step,
      };
  }
}

export function updateState(
  state: ConversationState,
  nextStep: ConversationStep,
  dataKey?: string,
  value?: string
): ConversationState {
  const newCollectedData = { ...state.collectedData };

  if (dataKey && value) {
    newCollectedData[dataKey] = value;
  }

  const qualificationComplete =
    nextStep === "ideation_confirmed" ||
    nextStep === "research_start" ||
    state.qualificationComplete;

  return {
    ...state,
    step: nextStep,
    collectedData: newCollectedData,
    qualificationComplete,
  };
}
