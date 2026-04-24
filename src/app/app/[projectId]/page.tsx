"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Sidebar } from "@/components/sidebar/sidebar";
import { ChatPanel } from "@/components/chat/chat-panel";
import { DocumentPanel } from "@/components/document/document-panel";
import { useProjectStore } from "@/store/project-store";
import { Icons } from "@/components/ui/icons";

export default function AppPage() {
  const params = useParams();
  const router = useRouter();
  const projectId = params.projectId as string;
  const initialized = useRef(false);
  const solutionMessageSent = useRef(false);
  const [mounted, setMounted] = useState(false);

  const {
    projects,
    currentProjectId,
    getCurrentProject,
    createProject,
    loadProject,
    sendWelcomeMessage,
    setPhase,
    processUserMessage,
    isLoading,
    isSidebarCollapsed,
    isDocumentPanelCollapsed,
    toggleSidebar,
    toggleDocumentPanel,
    welcomeSent,
    getResearchReport,
    getSelectedProblem,
    addMessage,
  } = useProjectStore();

  // Handle hydration mismatch - wait for client mount
  useEffect(() => {
    setMounted(true);
  }, []);

  const project = getCurrentProject();

  // Initialize or load project
  useEffect(() => {
    if (!mounted || initialized.current) return;
    initialized.current = true;

    // Check if project exists in storage
    const existingProject = projects.find(p => p.id === projectId);
    
    if (existingProject) {
      // Load existing project
      loadProject(projectId);
    } else {
      // Create new project with the ID from URL
      const newId = createProject(`Project ${projectId.slice(0, 8)}`);
      // If URL ID doesn't match created ID, redirect to the new project
      if (newId !== projectId) {
        router.replace(`/app/${newId}`);
      }
    }
  }, [mounted, projectId, projects, loadProject, createProject, router]);

  // Send welcome message only once after project is loaded
  useEffect(() => {
    if (mounted && project && !welcomeSent && currentProjectId === projectId) {
      const timer = setTimeout(() => {
        sendWelcomeMessage();
      }, 300);
      return () => clearTimeout(timer);
    }
  }, [mounted, project, welcomeSent, sendWelcomeMessage, currentProjectId, projectId]);

  // Send solution phase welcome message when entering solution phase
  useEffect(() => {
    if (!mounted || !project || project.currentPhase !== "solution") {
      solutionMessageSent.current = false;
      return;
    }
    
    // Check if there are already messages in solution phase
    const solutionMessages = project.messages.filter(m => m.phase === "solution");
    if (solutionMessages.length > 0 || solutionMessageSent.current) return;
    
    // Check if research was done
    const researchReport = getResearchReport();
    if (!researchReport) {
      // No research done - redirect back to research phase
      setPhase("research");
      return;
    }
    
    solutionMessageSent.current = true;
    
    // Get selected problem
    const selectedProblem = getSelectedProblem();
    
    // Generate first message using Gemini API for truly contextual hypotheses
    const generateFirstMessage = async () => {
      try {
        const response = await fetch("/api/solution/welcome", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            researchReport,
            selectedProblem,
          }),
        });
        
        if (response.ok) {
          const data = await response.json();
          addMessage("assistant", data.message);
        } else {
          // Fallback if API fails
          addMessage("assistant", generateFallbackMessage(researchReport, selectedProblem));
        }
      } catch (error) {
        // Fallback if API fails
        addMessage("assistant", generateFallbackMessage(researchReport, selectedProblem));
      }
    };
    
    // Fallback message generator
    const generateFallbackMessage = (report: any, problem: any) => {
      if (!problem) {
        const topProblems = report.topProblems.slice(0, 3);
        const problemsList = topProblems.map((p: any, i: number) => 
          `${i + 1}. **${p.problem}** (intensity: ${p.intensity}/10)\n   _${p.evidence}_`
        ).join("\n\n");
        
        return `I've analyzed your research. Before we design a solution, which problem do you want to solve?

**Top problems identified:**

${problemsList}

**Which one resonates most?** Pick one and I'll share my hypotheses for how to approach it.`;
      }
      
      // Search for brand in ALL context (title, problem, evidence, quote)
      const fullContext = `${report.title || ""} ${problem.problem} ${problem.evidence} ${problem.quote || ""}`;
      const brandMatch = fullContext.match(/ledger|trezor|tesla|amazon|uber|shopify|stripe|apple|google|microsoft|meta|facebook/i);
      const brandName = brandMatch ? brandMatch[0] : null;
      
      const otherProblems = report.topProblems
        .filter((p: any) => p.problem !== problem.problem)
        .slice(0, 2);
      
      return `I've studied your research on **"${report.title || "your topic"}"**. Let me show you what I understand:

---

**The Problem You've Chosen:** "${problem.problem}"
- Intensity: ${problem.intensity}/10
- Evidence: ${problem.evidence}
${problem.quote ? `- User quote: *"${problem.quote}"*` : ""}

${otherProblems.length > 0 ? `**Other problems from your research:**
${otherProblems.map((p: any) => `• ${p.problem} (${p.intensity}/10)`).join("\n")}` : ""}

---

Now let's design your solution. I'll guide you through **5 levels**, making hypotheses based on your research that you can confirm or correct.

**LEVEL 1: Strategy**

${brandName ? `Based on the user frustration with **${brandName}** in your research, here's my hypothesis:

**My recommendation: B2C approach** - Build an independent tool that helps frustrated ${brandName} users directly. They're actively searching for help (as shown by the quote "${problem.quote?.slice(0, 100)}..."), so there's clear demand.

The alternative would be **B2B** - pitching this TO ${brandName} as a solution they integrate. But based on the frustration level (${problem.intensity}/10), users might not trust ${brandName}-branded solutions right now.

**Does B2C resonate with you, or do you see it differently?**` : `Based on your research showing "${problem.problem}" with intensity ${problem.intensity}/10, I need to understand who we're building for.

Looking at the evidence: "${problem.evidence.slice(0, 150)}..."

**My hypothesis:** This seems like a problem affecting end users directly. I'd lean toward a **B2C solution** where users pay for relief from this pain point.

But you might see it as a **B2B opportunity** - selling to companies who want to solve this for their customers.

**Which direction makes more sense given what you learned in the research?**`}`;
    };
    
    const timer = setTimeout(() => {
      generateFirstMessage();
    }, 300);
    
    return () => clearTimeout(timer);
  }, [mounted, project?.currentPhase, project?.messages, getResearchReport, getSelectedProblem, addMessage, setPhase]);

  // Show loading until mounted and project loaded
  if (!mounted || !project) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-bg">
        <Icons.loading className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="h-screen flex overflow-hidden">
      <Sidebar
        currentPhase={project.currentPhase}
        phases={project.phases}
        onPhaseChange={setPhase}
        projectName={project.name}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={toggleSidebar}
      />

      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 min-w-0">
          <ChatPanel
            messages={project.messages}
            onSendMessage={processUserMessage}
            isLoading={isLoading}
            currentPhase={project.currentPhase}
          />
        </div>

        <DocumentPanel
          document={project.document}
          currentPhase={project.currentPhase}
          isCollapsed={isDocumentPanelCollapsed}
          onToggleCollapse={toggleDocumentPanel}
        />
      </div>
    </div>
  );
}
