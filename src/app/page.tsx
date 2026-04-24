"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Icons } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import Link from "next/link";

export default function LandingPage() {
  const [ideaInput, setIdeaInput] = useState("");

  return (
    <div className="min-h-screen bg-bg">
      {/* Navigation */}
      <nav className="sticky top-0 z-50 bg-bg/80 backdrop-blur-xl border-b border-line/50">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary flex items-center justify-center">
              <Icons.sparkles className="w-5 h-5 text-primary-foreground" />
            </div>
            <span className="font-semibold text-fg text-lg tracking-tight">Iceberg</span>
          </Link>

          <div className="hidden md:flex items-center gap-1">
            <Link href="#how-it-works" className="px-4 py-2 text-sm text-fg-secondary hover:text-fg hover:bg-bg-secondary rounded-xl transition-all">
              How it works
            </Link>
            <Link href="#method" className="px-4 py-2 text-sm text-fg-secondary hover:text-fg hover:bg-bg-secondary rounded-xl transition-all">
              Method
            </Link>
          </div>

          <div className="flex items-center gap-2">
            <Link 
              href="/login"
              className="px-4 py-2 text-sm font-medium text-fg-secondary hover:text-fg transition-colors"
            >
              Sign in
            </Link>
            <Link
              href="/login"
              className="px-5 py-2.5 rounded-xl bg-fg text-bg text-sm font-medium hover:bg-fg/90 transition-all shadow-sm"
            >
              Get started
            </Link>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="pt-20 pb-32 px-6">
        <div className="max-w-4xl mx-auto">
          {/* Badge */}
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex justify-center mb-8"
          >
            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-primary-light border border-primary/20">
              <div className="w-2 h-2 rounded-full bg-primary animate-pulse" />
              <span className="text-sm font-medium text-primary">AI-Powered Problem Discovery</span>
            </div>
          </motion.div>

          {/* Main heading */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-center mb-6"
          >
            <h1 className="text-5xl md:text-6xl font-bold text-fg leading-[1.1] tracking-tight">
              Find problems
              <br />
              <span className="text-primary">worth solving</span>
            </h1>
          </motion.div>

          {/* Subtitle */}
          <motion.p
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.15 }}
            className="text-center text-lg text-fg-secondary mb-12 max-w-2xl mx-auto leading-relaxed"
          >
            Most startups fail because they solve problems nobody has. 
            Iceberg helps you discover and validate real user pain points before you invest time and money.
          </motion.p>

          {/* Main input card */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.2 }}
            className="max-w-2xl mx-auto"
          >
            <div className="bg-surface rounded-3xl border border-line shadow-lg overflow-hidden">
              <div className="p-6">
                <label className="block text-sm font-medium text-fg mb-3">
                  What problem are you curious about?
                </label>
                <textarea
                  value={ideaInput}
                  onChange={(e) => setIdeaInput(e.target.value)}
                  placeholder="e.g., Busy professionals struggle to plan healthy meals during the week..."
                  rows={3}
                  className="w-full bg-bg-secondary/50 rounded-xl p-4 text-fg placeholder:text-fg-muted/60 resize-none focus:outline-none focus:ring-2 focus:ring-primary/20 text-base leading-relaxed border border-line/50"
                />
              </div>
              <div className="px-6 py-4 bg-bg-secondary/30 border-t border-line/50 flex items-center justify-between">
                <p className="text-sm text-fg-muted">
                  AI will help you validate if this is a real problem
                </p>
                <Link
                  href="/login"
                  className={cn(
                    "inline-flex items-center gap-2 px-6 py-2.5 rounded-xl font-medium text-sm transition-all",
                    ideaInput.trim() 
                      ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                      : "bg-fg text-bg hover:bg-fg/90"
                  )}
                >
                  <span>Start exploring</span>
                  <Icons.arrowRight className="w-4 h-4" />
                </Link>
              </div>
            </div>

            {/* Value props */}
            <div className="flex items-center justify-center gap-8 mt-8">
              <div className="flex items-center gap-2 text-sm text-fg-muted">
                <Icons.check className="w-4 h-4 text-primary" />
                <span>Uncover hidden needs</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-fg-muted">
                <Icons.check className="w-4 h-4 text-primary" />
                <span>Talk to real users</span>
              </div>
              <div className="flex items-center gap-2 text-sm text-fg-muted">
                <Icons.check className="w-4 h-4 text-primary" />
                <span>Validate before building</span>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Problem Section */}
      <section className="py-24 px-6 bg-bg-secondary/50">
        <div className="max-w-4xl mx-auto text-center">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
          >
            <span className="inline-block px-3 py-1 rounded-full bg-error-muted text-error text-sm font-medium mb-4">
              The Problem
            </span>
            <h2 className="text-3xl md:text-4xl font-bold text-fg mb-6">
              90% of startups fail because they
              <br />build something nobody wants
            </h2>
            <p className="text-lg text-fg-secondary max-w-2xl mx-auto mb-12">
              Founders fall in love with their solution before understanding the problem. 
              They spend months building, only to discover users don&apos;t care.
            </p>
          </motion.div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              { emoji: "💸", stat: "42%", label: "fail due to no market need" },
              { emoji: "⏰", stat: "12 mo", label: "average time wasted on bad ideas" },
              { emoji: "🎯", stat: "1/10", label: "actually talk to users first" },
            ].map((item, index) => (
              <motion.div
                key={index}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                className="bg-surface rounded-2xl border border-line p-6"
              >
                <div className="text-3xl mb-3">{item.emoji}</div>
                <div className="text-2xl font-bold text-fg mb-1">{item.stat}</div>
                <p className="text-sm text-fg-muted">{item.label}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Method Section */}
      <section id="method" className="py-24 px-6">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <motion.span
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              className="inline-block px-3 py-1 rounded-full bg-primary-muted text-primary text-sm font-medium mb-4"
            >
              The Iceberg Method
            </motion.span>
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-3xl md:text-4xl font-bold text-fg mb-4"
            >
              Go deep before you build
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className="text-lg text-fg-secondary max-w-2xl mx-auto"
            >
              Like an iceberg, the real problem is hidden beneath the surface. 
              We help you explore what&apos;s really going on.
            </motion.p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {[
              {
                phase: "01",
                icon: Icons.ideation,
                title: "Explore the Problem",
                description: "Dig deep into the problem space. AI asks probing questions to help you understand who suffers, how often, and why current solutions fail.",
                badge: "Discover",
                badgeColor: "bg-warning-muted text-warning",
              },
              {
                phase: "02",
                icon: Icons.research,
                title: "Validate with Evidence",
                description: "AI researches real user discussions, market data, and existing solutions to validate if this problem is worth solving.",
                badge: "Validate",
                badgeColor: "bg-primary-muted text-primary",
              },
              {
                phase: "03",
                icon: Icons.solution,
                title: "Document Insights",
                description: "Get a clear research document with user pain points, market context, and validated insights to guide your next steps.",
                badge: "Understand",
                badgeColor: "bg-success-muted text-success",
              },
            ].map((feature, index) => (
              <motion.div
                key={feature.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                className="group"
              >
                <div className="h-full bg-surface rounded-2xl border border-line p-6 hover:shadow-lg hover:border-line-hover transition-all duration-300">
                  <div className="flex items-start justify-between mb-6">
                    <div className="w-12 h-12 rounded-2xl bg-bg-secondary flex items-center justify-center group-hover:bg-primary-muted transition-colors">
                      <feature.icon className="w-6 h-6 text-fg-muted group-hover:text-primary transition-colors" />
                    </div>
                    <span className={cn("text-xs font-medium px-2.5 py-1 rounded-full", feature.badgeColor)}>
                      {feature.badge}
                    </span>
                  </div>
                  <div className="text-xs font-medium text-fg-muted mb-2">Phase {feature.phase}</div>
                  <h3 className="text-xl font-semibold text-fg mb-3">{feature.title}</h3>
                  <p className="text-fg-secondary leading-relaxed">{feature.description}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="py-24 px-6 bg-bg-secondary/50">
        <div className="max-w-6xl mx-auto">
          <div className="text-center mb-16">
            <motion.span
              initial={{ opacity: 0 }}
              whileInView={{ opacity: 1 }}
              viewport={{ once: true }}
              className="inline-block px-3 py-1 rounded-full bg-primary-muted text-primary text-sm font-medium mb-4"
            >
              How it works
            </motion.span>
            <motion.h2
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              className="text-3xl md:text-4xl font-bold text-fg mb-4"
            >
              A conversation, not a form
            </motion.h2>
            <motion.p
              initial={{ opacity: 0, y: 10 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ delay: 0.1 }}
              className="text-lg text-fg-secondary max-w-2xl mx-auto"
            >
              Like talking to a smart advisor who asks the right questions
            </motion.p>
          </div>

          <div className="grid md:grid-cols-3 gap-8">
            {[
              {
                step: "1",
                title: "Share your observation",
                description: "Tell us about a problem you've noticed. No need for a solution yet—just the pain point you're curious about.",
              },
              {
                step: "2",
                title: "AI digs deeper",
                description: "We ask clarifying questions one at a time. Who has this problem? How often? What do they currently do?",
              },
              {
                step: "3",
                title: "Get validated insights",
                description: "AI researches real discussions, market data, and trends to confirm if this problem is real and worth pursuing.",
              },
            ].map((item, index) => (
              <motion.div
                key={item.step}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: index * 0.1 }}
                className="relative"
              >
                {index < 2 && (
                  <div className="hidden md:block absolute top-8 left-[calc(50%+40px)] w-[calc(100%-80px)] h-px bg-line" />
                )}
                <div className="text-center">
                  <div className="w-16 h-16 rounded-2xl bg-surface border border-line shadow-sm flex items-center justify-center mx-auto mb-6">
                    <span className="text-2xl font-bold text-primary">{item.step}</span>
                  </div>
                  <h3 className="text-lg font-semibold text-fg mb-2">{item.title}</h3>
                  <p className="text-fg-secondary">{item.description}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Quote */}
      <section className="py-24 px-6">
        <div className="max-w-3xl mx-auto">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-center"
          >
            <div className="w-16 h-16 rounded-2xl bg-primary-muted flex items-center justify-center mx-auto mb-8">
              <span className="text-3xl">&ldquo;</span>
            </div>
            <blockquote className="text-2xl md:text-3xl text-fg font-medium leading-relaxed mb-8">
              Fall in love with the problem, not the solution.
            </blockquote>
            <p className="text-fg-muted">
              — Ash Maurya, Running Lean
            </p>
          </motion.div>
        </div>
      </section>

      {/* CTA Section */}
      <section className="py-24 px-6 bg-bg-secondary/50">
        <div className="max-w-3xl mx-auto text-center">
          <motion.h2
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="text-3xl md:text-4xl font-bold text-fg mb-4"
          >
            Ready to discover real problems?
          </motion.h2>
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.1 }}
            className="text-lg text-fg-secondary mb-8"
          >
            Stop guessing. Start understanding what users actually need.
          </motion.p>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: 0.2 }}
          >
            <Link
              href="/login"
              className="inline-flex items-center gap-2 px-8 py-4 rounded-2xl bg-fg text-bg text-lg font-medium hover:bg-fg/90 transition-all shadow-lg"
            >
              Start exploring for free
              <Icons.arrowRight className="w-5 h-5" />
            </Link>
          </motion.div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-12 px-6 border-t border-line">
        <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary flex items-center justify-center">
              <Icons.sparkles className="w-4 h-4 text-primary-foreground" />
            </div>
            <span className="font-semibold text-fg">Iceberg</span>
          </div>
          <p className="text-sm text-fg-muted">
            © 2024 Iceberg. Discover problems worth solving.
          </p>
        </div>
      </footer>
    </div>
  );
}
