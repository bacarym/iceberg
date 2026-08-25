"use client";

import {
  Lightbulb,
  Search,
  FlaskConical,
  Send,
  ChevronRight,
  ChevronDown,
  Check,
  Loader2,
  AlertCircle,
  FileText,
  Download,
  Upload,
  Copy,
  MoreHorizontal,
  MoreVertical,
  Trash2,
  Plus,
  Settings,
  User,
  LogOut,
  Moon,
  Sun,
  Sparkles,
  Bot,
  ExternalLink,
  Clock,
  Globe,
  MessageSquare,
  ArrowRight,
  Zap,
  Target,
  TrendingUp,
  Users,
  DollarSign,
  Shield,
  Bookmark,
  Share2,
  RefreshCw,
  X,
  Menu,
  PanelRightClose,
  PanelRightOpen,
  Paperclip,
} from "lucide-react";

export const Icons = {
  // Phase icons
  ideation: Lightbulb,
  research: Search,
  solution: FlaskConical,
  
  // Actions
  send: Send,
  paperclip: Paperclip,
  download: Download,
  upload: Upload,
  copy: Copy,
  more: MoreHorizontal,
  moreVertical: MoreVertical,
  trash: Trash2,
  plus: Plus,
  settings: Settings,
  logout: LogOut,
  refresh: RefreshCw,
  close: X,
  menu: Menu,
  externalLink: ExternalLink,
  share: Share2,
  bookmark: Bookmark,
  
  // Navigation
  chevronRight: ChevronRight,
  chevronDown: ChevronDown,
  arrowRight: ArrowRight,
  panelClose: PanelRightClose,
  panelOpen: PanelRightOpen,
  
  // Status
  check: Check,
  loading: Loader2,
  error: AlertCircle,
  
  // Content
  document: FileText,
  user: User,
  bot: Bot,
  message: MessageSquare,
  sparkles: Sparkles,
  
  // Theme
  moon: Moon,
  sun: Sun,
  
  // Research
  clock: Clock,
  globe: Globe,
  search: Search,
  
  // Metrics
  zap: Zap,
  target: Target,
  trending: TrendingUp,
  users: Users,
  dollar: DollarSign,
  shield: Shield,
};

export type IconName = keyof typeof Icons;

