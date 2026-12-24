import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Background,
  BackgroundVariant,
  Connection,
  ConnectionLineType,
  EdgeTypes,
  MiniMap,
  NodeTypes,
  OnConnectEnd,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Download,
  LayoutGrid,
  ListChecks,
  Maximize2,
  Minus,
  Moon,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Redo2,
  Save,
  Search,
  Send,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Undo2,
  Upload,
  Workflow,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api/client';
import { FALLBACK_PRESETS, SAMPLE_ALL_IN_ONE_FLOW } from '../api/presetsData';
import {
  BotSummary,
  CustomEmojiItem,
  EdgePathStyle,
  EmojiPack,
  FlowButton,
  FlowEdge,
  FlowGraph,
  FlowNode,
  FlowNodeType,
  KeywordTrigger,
  PaymentProviderId,
  Preset,
  SimulatedBotMessage,
} from '../api/types';
import { getModuleIconName, KubaiIcon } from '../components/KubaiIcon';
import { RichTelegramText, TG_EFFECTS } from '../components/RichTelegramText';
import { CopilotSidebar } from '../components/studio/CopilotSidebar';
import {
  DrendorCustomEdge,
  DrendorRFEdge,
} from '../components/studio/DrendorCustomEdge';
import {
  DrendorCustomNode,
  DrendorRFNode,
} from '../components/studio/DrendorCustomNode';
import {
  ARROW_COLOR_PRESETS,
  beautifyAndColorEdges,
  computeBfsAutoLayout,
  computeFlowHealth,
  createDefaultFlowNode,
  getNodeOutputPorts,
  NODE_META,
  QUICK_ADD_TYPES,
} from '../components/studio/flowMeta';
import { ModulesPanel } from '../components/studio/ModulesPanel';
import { NodeAndEdgeInspector } from '../components/studio/NodeAndEdgeInspector';
import { SimpleStepsEditor } from '../components/studio/SimpleStepsEditor';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';

const nodeTypes: NodeTypes = {
  drendorBlock: DrendorCustomNode as any,
};

const edgeTypes: EdgeTypes = {
  drendorEdge: DrendorCustomEdge as any,
};

const STARTER_EMOJIS: CustomEmojiItem[] = [
  { custom_emoji_id: '5368324170671202286', emoji: '🔥', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5370869711888194012', emoji: '💎', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5427009714745517609', emoji: '⚡', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5463156270808699513', emoji: '🚀', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5397782960512444700', emoji: '❤️', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5445284980978621387', emoji: '👑', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5386367538735104399', emoji: '✨', file_id: '', thumb_url: '' },
  { custom_emoji_id: '5373141891321699086', emoji: '🎁', file_id: '', thumb_url: '' },
];

type RightPanelTab = 'modules' | 'copilot' | 'inspector' | 'simulator';

interface ChatTurn {
  id: string;
  role: 'user' | 'bot';
  text: string;
  effect_id?: string;
  buttons?: FlowButton[];
  ad_footer?: string;
}

interface LiveBuildBannerState {
  current: number;
  total: number;
  label: string;
  done: boolean;
}

function rfToFlowGraph(nodes: DrendorRFNode[], edges: DrendorRFEdge[]): FlowGraph {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.data.flowType,
      position: { x: Math.round(n.position.x), y: Math.round(n.position.y) },
      data: n.data.nodeData,
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      sourceHandle: e.sourceHandle || 'out',
      target: e.target,
      color: e.data?.color || '#E11D48',
      pathStyle: e.data?.pathStyle || 'smoothstep',
      animated: Boolean(e.data?.animated),
      label: e.data?.label || '',
      strokeWidth: e.data?.strokeWidth || 2.5,
    })),
  };
}

function flowGraphToRf(
  flow: FlowGraph,
  onDuplicateNode: (id: string) => void,
  onDeleteNode: (id: string) => void
): { nodes: DrendorRFNode[]; edges: DrendorRFEdge[] } {
  return {
    nodes: flow.nodes.map((n) => ({
      id: n.id,
      type: 'drendorBlock',
      position: n.position,
      data: {
        flowType: n.type,
        nodeData: n.data,
        onDuplicateNode,
        onDeleteNode,
      },
    })),
    edges: flow.edges.map((e) => ({
      id: e.id,
      type: 'drendorEdge',
      source: e.source,
      sourceHandle: e.sourceHandle || 'out',
      target: e.target,
      targetHandle: 'in',
      data: {
        color: e.color || '#E11D48',
        pathStyle: e.pathStyle || 'smoothstep',
        animated: Boolean(e.animated),
        label: e.label || '',
        strokeWidth: e.strokeWidth || 2.5,
      },
    })),
  };
}

function orderNodesBfs(flow: FlowGraph): FlowNode[] {
  if (flow.nodes.length <= 1) return flow.nodes;
  const byId = new Map<string, FlowNode>();
  for (const n of flow.nodes) byId.set(n.id, n);

  const start = flow.nodes.find((n) => n.type === 'start') || flow.nodes[0];
  const visited = new Set<string>([start.id]);
  const ordered: FlowNode[] = [start];
  const queue: string[] = [start.id];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const e of flow.edges) {
      if (e.source === curr && !visited.has(e.target)) {
        const tgt = byId.get(e.target);
        if (tgt) {
          visited.add(tgt.id);
          ordered.push(tgt);
          queue.push(tgt.id);
        }
      }
    }
  }
  for (const n of flow.nodes) {
    if (!visited.has(n.id)) ordered.push(n);
  }
  return ordered;
}

const StudioInner: React.FC = () => {
  const { botId = 'demo' } = useParams<{ botId: string }>();
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { pushToast } = useToast();
  const { screenToFlowPosition, fitView, zoomIn, zoomOut } = useReactFlow();

  const [bot, setBot] = useState<BotSummary | null>(null);
  const [triggers, setTriggers] = useState<KeywordTrigger[]>([]);
  const [presets, setPresets] = useState<Preset[]>(FALLBACK_PRESETS);

  // Undo / Redo History Stacks
  const pastRef = useRef<FlowGraph[]>([]);
  const futureRef = useRef<FlowGraph[]>([]);
  const [, bumpHistoryTick] = useState<number>(0);

  // Clean IDE UI State
  const [editorMode, setEditorMode] = useState<'canvas' | 'simple'>('canvas');
  const [rightTab, setRightTab] = useState<RightPanelTab>('modules');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(
    () => typeof window !== 'undefined' && window.innerWidth < 860
  );
  const [isDragOverCanvas, setIsDragOverCanvas] = useState<boolean>(false);
  const [presetsPickerOpen, setPresetsPickerOpen] = useState<boolean>(false);
  const [presetSearch, setPresetSearch] = useState<string>('');
  const [presetCategory, setPresetCategory] = useState<string>('all');
  const [selectedNodeId, setSelectedNodeId] = useState<string>('n_welcome');
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [highlightWarnings, setHighlightWarnings] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [dirty, setDirty] = useState<boolean>(false);

  // Live Step-by-Step AI Build Animation State
  const [liveBuildStatus, setLiveBuildStatus] = useState<LiveBuildBannerState | null>(null);
  const buildRunIdRef = useRef<number>(0);
  const buildTimersRef = useRef<number[]>([]);
  const pendingFinalBuildRef = useRef<{ flow: FlowGraph; triggers: KeywordTrigger[] } | null>(null);

  // Quick-Add Menu on dropping arrow on empty canvas
  const [quickAddMenu, setQuickAddMenu] = useState<{
    clientX: number;
    clientY: number;
    flowX: number;
    flowY: number;
    sourceNodeId: string;
    sourceHandle: string;
  } | null>(null);

  // Emoji Picker state
  const [emojiLink, setEmojiLink] = useState<string>('https://t.me/addemoji/RestrictedEmoji');
  const [emojiPacks, setEmojiPacks] = useState<EmojiPack[]>([
    { title: 'Базовые TG Premium', name: 'starter', emojis: STARTER_EMOJIS },
  ]);
  const [loadingPack, setLoadingPack] = useState<boolean>(false);

  // Simulator state
  const [chatLog, setChatLog] = useState<ChatTurn[]>([]);
  const [simInput, setSimInput] = useState<string>('');
  const [simRunning, setSimRunning] = useState<boolean>(false);

  // Stable callbacks via refs so node data never goes stale
  const dupRef = useRef<(id: string) => void>(() => {});
  const delRef = useRef<(id: string) => void>(() => {});
  const stableDup = useCallback((id: string) => dupRef.current(id), []);
  const stableDel = useCallback((id: string) => delRef.current(id), []);

  const initialRf = useMemo(
    () => flowGraphToRf(SAMPLE_ALL_IN_ONE_FLOW, stableDup, stableDel),
    [stableDup, stableDel]
  );

  const [rfNodes, setRfNodes, onNodesChange] = useNodesState<DrendorRFNode>(initialRf.nodes);
  const [rfEdges, setRfEdges, onEdgesChange] = useEdgesState<DrendorRFEdge>(initialRf.edges);

  const currentFlow = useMemo(() => rfToFlowGraph(rfNodes, rfEdges), [rfNodes, rfEdges]);
  const flowHealth = useMemo(() => computeFlowHealth(currentFlow), [currentFlow]);

  const clearBuildTimers = useCallback(() => {
    for (const id of buildTimersRef.current) window.clearTimeout(id);
    buildTimersRef.current = [];
  }, []);

  useEffect(() => () => clearBuildTimers(), [clearBuildTimers]);

  // Sync warning highlight flags onto rfNodes without erasing `measured`
  useEffect(() => {
    setRfNodes((nds) =>
      nds.map((n) => {
        const pseudo: FlowNode = {
          id: n.id,
          type: n.data.flowType,
          position: n.position,
          data: n.data.nodeData,
        };
        const unconnectedHandles = getNodeOutputPorts(pseudo)
          .filter((p) => flowHealth.unconnectedKeys.has(`${n.id}::${p.handle}`))
          .map((p) => p.handle);

        const prevHandles = (n.data.unconnectedHandles || []).join('|');
        const nextHandles = unconnectedHandles.join('|');
        if (
          n.data.highlightUnconnected === highlightWarnings &&
          prevHandles === nextHandles
        ) {
          return n;
        }
        return {
          ...n,
          data: {
            ...n.data,
            highlightUnconnected: highlightWarnings,
            unconnectedHandles,
          },
        };
      })
    );
  }, [highlightWarnings, flowHealth.unconnectedKeys, setRfNodes]);

  const pushSnapshotToUndo = useCallback(() => {
    pastRef.current = [...pastRef.current.slice(-29), rfToFlowGraph(rfNodes, rfEdges)];
    futureRef.current = [];
    bumpHistoryTick((t) => t + 1);
    setDirty(true);
  }, [rfNodes, rfEdges]);

  const loadFullFlowGraph = useCallback(
    (nextFlow: FlowGraph, recordHistory = true) => {
      if (recordHistory) {
        pastRef.current = [...pastRef.current.slice(-29), rfToFlowGraph(rfNodes, rfEdges)];
        futureRef.current = [];
        bumpHistoryTick((t) => t + 1);
        setDirty(true);
      }
      const converted = flowGraphToRf(nextFlow, stableDup, stableDel);
      setRfNodes(converted.nodes);
      setRfEdges(converted.edges);
    },
    [rfNodes, rfEdges, setRfNodes, setRfEdges, stableDup, stableDel]
  );

  // =========================================================================
  // LIVE STEP-BY-STEP AI BUILD ANIMATION ON THE CANVAS
  // =========================================================================
  const finishBuildImmediately = useCallback(
    async (finalFlow: FlowGraph, finalTriggers: KeywordTrigger[], runId: number) => {
      if (buildRunIdRef.current !== runId) return;
      clearBuildTimers();
      pendingFinalBuildRef.current = null;

      const cleanRf = flowGraphToRf(finalFlow, stableDup, stableDel);
      setRfNodes(cleanRf.nodes);
      setRfEdges(cleanRf.edges);
      if (finalTriggers.length > 0) setTriggers(finalTriggers);

      const focusNode =
        finalFlow.nodes.find((n) => n.type === 'message') || finalFlow.nodes[0];
      if (focusNode) setSelectedNodeId(focusNode.id);
      setSelectedEdgeId(null);

      window.setTimeout(() => {
        fitView({ duration: 380, padding: 0.2 });
      }, 60);

      // Auto-save to backend
      if (botId !== 'demo') {
        try {
          await api.saveBotFlow(botId, finalFlow);
          if (finalTriggers.length > 0) {
            await api.saveBotTriggers(botId, finalTriggers).catch(() => {});
          }
          setDirty(false);
        } catch {
          setDirty(true);
        }
      } else {
        setDirty(false);
      }

      setLiveBuildStatus({
        current: finalFlow.nodes.length,
        total: finalFlow.nodes.length,
        label: `Готово! Добавлено ${finalFlow.nodes.length} кубиков и ${finalFlow.edges.length} связей`,
        done: true,
      });

      const hideTimer = window.setTimeout(() => {
        if (buildRunIdRef.current === runId) {
          setLiveBuildStatus(null);
        }
      }, 3600);
      buildTimersRef.current.push(hideTimer);
    },
    [botId, clearBuildTimers, fitView, setRfEdges, setRfNodes, stableDel, stableDup]
  );

  const startLiveCanvasBuild = useCallback(
    ({
      flow: rawFlow,
      triggers: nextTriggers = [],
      buildLog = [],
    }: {
      flow: FlowGraph;
      triggers?: KeywordTrigger[];
      buildLog?: string[];
      reply?: string;
      modelUsed?: string;
    }) => {
      const laidOut = computeBfsAutoLayout(rawFlow);
      const orderedNodes = orderNodesBfs(laidOut);
      if (orderedNodes.length === 0) return;

      clearBuildTimers();
      const runId = ++buildRunIdRef.current;
      pendingFinalBuildRef.current = { flow: laidOut, triggers: nextTriggers };

      // Record previous flow for Undo & switch cleanly to Canvas
      pushSnapshotToUndo();
      setEditorMode('canvas');
      setSelectedEdgeId(null);
      setPresetsPickerOpen(false);

      // Clear canvas so nodes and arrows construct live from scratch
      setRfNodes([]);
      setRfEdges([]);
      setLiveBuildStatus({
        current: 0,
        total: orderedNodes.length,
        label: 'Запускаем сборку сценария...',
        done: false,
      });

      const addedNodeIds = new Set<string>();
      const addedEdgeIds = new Set<string>();
      let maxScheduledTime = 0;

      orderedNodes.forEach((node, idx) => {
        const nodeDelay = 120 + idx * 240;
        if (nodeDelay > maxScheduledTime) maxScheduledTime = nodeDelay;

        const tNode = window.setTimeout(() => {
          if (buildRunIdRef.current !== runId) return;

          addedNodeIds.add(node.id);
          const stepCaption =
            buildLog[idx] ||
            `Добавляем кубик «${node.data.label || NODE_META[node.type]?.title || node.type}»...`;

          setLiveBuildStatus({
            current: idx + 1,
            total: orderedNodes.length,
            label: stepCaption,
            done: false,
          });

          const rfNode: DrendorRFNode = {
            id: node.id,
            type: 'drendorBlock',
            position: node.position,
            data: {
              flowType: node.type,
              nodeData: node.data,
              aiEntering: true,
              onDuplicateNode: stableDup,
              onDeleteNode: stableDel,
            },
          };

          setRfNodes((prev) => [...prev, rfNode]);

          // Smooth camera framing every 2 nodes or on final node
          if (idx === 0 || idx % 2 === 1 || idx === orderedNodes.length - 1) {
            window.requestAnimationFrame(() => {
              fitView({ duration: 350, padding: 0.22 });
            });
          }

          // Reveal any edges whose source & target are now both on canvas!
          const readyEdges = laidOut.edges.filter(
            (e) =>
              !addedEdgeIds.has(e.id) &&
              addedNodeIds.has(e.source) &&
              addedNodeIds.has(e.target)
          );

          readyEdges.forEach((edge, eIdx) => {
            addedEdgeIds.add(edge.id);
            const tEdge = window.setTimeout(() => {
              if (buildRunIdRef.current !== runId) return;
              const rfEdge: DrendorRFEdge = {
                id: edge.id,
                type: 'drendorEdge',
                source: edge.source,
                sourceHandle: edge.sourceHandle || 'out',
                target: edge.target,
                targetHandle: 'in',
                data: {
                  color: edge.color || '#E11D48',
                  pathStyle: edge.pathStyle || 'smoothstep',
                  animated: Boolean(edge.animated),
                  aiDrawing: true,
                  label: edge.label || '',
                  strokeWidth: edge.strokeWidth || 2.5,
                },
              };
              setRfEdges((prev) => [...prev, rfEdge]);
            }, 90 + eIdx * 160);
            buildTimersRef.current.push(tEdge);
          });
        }, nodeDelay);

        buildTimersRef.current.push(tNode);
      });

      // Finalize cleanly after last node & its edges finish drawing
      const settleDelay = maxScheduledTime + 680;
      const tDone = window.setTimeout(() => {
        finishBuildImmediately(laidOut, nextTriggers, runId);
      }, settleDelay);
      buildTimersRef.current.push(tDone);
    },
    [
      clearBuildTimers,
      finishBuildImmediately,
      fitView,
      pushSnapshotToUndo,
      setRfEdges,
      setRfNodes,
      stableDel,
      stableDup,
    ]
  );

  // Ref for triggering animation from location.state cleanly once without loop deps
  const animatedNavHandledRef = useRef<boolean>(false);
  const startLiveBuildRef = useRef(startLiveCanvasBuild);
  startLiveBuildRef.current = startLiveCanvasBuild;
  const fitViewRef = useRef(fitView);
  fitViewRef.current = fitView;

  dupRef.current = (nodeId: string) => {
    const src = rfNodes.find((n) => n.id === nodeId);
    if (!src) return;
    pushSnapshotToUndo();
    const newId = `n_${src.data.flowType}_${Date.now().toString(36)}`;
    const clonedNode: DrendorRFNode = {
      id: newId,
      type: 'drendorBlock',
      position: { x: src.position.x + 56, y: src.position.y + 72 },
      selected: true,
      data: {
        flowType: src.data.flowType,
        nodeData: {
          ...JSON.parse(JSON.stringify(src.data.nodeData)),
          label: `${src.data.nodeData.label || NODE_META[src.data.flowType].title} (копия)`,
        },
        onDuplicateNode: stableDup,
        onDeleteNode: stableDel,
      },
    };
    setRfNodes((nds) => [...nds.map((x) => ({ ...x, selected: false })), clonedNode]);
    setSelectedNodeId(newId);
    setSelectedEdgeId(null);
    setRightTab('inspector');
    pushToast('Кубик продублирован');
  };

  delRef.current = (nodeId: string) => {
    const target = rfNodes.find((n) => n.id === nodeId);
    if (
      target?.data.flowType === 'start' &&
      rfNodes.filter((n) => n.data.flowType === 'start').length <= 1
    ) {
      pushToast('Стартовый кубик /start должен оставаться в сценарии', 'info');
      return;
    }
    pushSnapshotToUndo();
    setRfNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setRfEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
  };

  const handleUndo = useCallback(() => {
    if (pastRef.current.length === 0) return;
    const prevFlow = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [rfToFlowGraph(rfNodes, rfEdges), ...futureRef.current.slice(0, 29)];
    const converted = flowGraphToRf(prevFlow, stableDup, stableDel);
    setRfNodes(converted.nodes);
    setRfEdges(converted.edges);
    bumpHistoryTick((t) => t + 1);
    setDirty(true);
  }, [rfNodes, rfEdges, setRfNodes, setRfEdges, stableDup, stableDel]);

  const handleRedo = useCallback(() => {
    if (futureRef.current.length === 0) return;
    const nextFlow = futureRef.current[0];
    futureRef.current = futureRef.current.slice(1);
    pastRef.current = [...pastRef.current.slice(-29), rfToFlowGraph(rfNodes, rfEdges)];
    const converted = flowGraphToRf(nextFlow, stableDup, stableDel);
    setRfNodes(converted.nodes);
    setRfEdges(converted.edges);
    bumpHistoryTick((t) => t + 1);
    setDirty(true);
  }, [rfNodes, rfEdges, setRfNodes, setRfEdges, stableDup, stableDel]);

  // Keyboard Ctrl+Z / Ctrl+Y / Escape
  useEffect(() => {
    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        setPresetsPickerOpen(false);
        setQuickAddMenu(null);
      }
      const tag = (ev.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'z') {
        ev.preventDefault();
        if (ev.shiftKey) handleRedo();
        else handleUndo();
      } else if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === 'y') {
        ev.preventDefault();
        handleRedo();
      } else if (ev.key === 'Delete' || ev.key === 'Backspace') {
        if (selectedEdgeId) {
          ev.preventDefault();
          pushSnapshotToUndo();
          setRfEdges((eds) => eds.filter((e) => e.id !== selectedEdgeId));
          setSelectedEdgeId(null);
        } else if (selectedNodeId) {
          const sel = rfNodes.find((n) => n.id === selectedNodeId);
          if (sel && sel.selected) {
            ev.preventDefault();
            delRef.current(selectedNodeId);
          }
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, selectedEdgeId, selectedNodeId, rfNodes, pushSnapshotToUndo, setRfEdges]);

  // Load Bot & Presets once per botId (or animate AI Generated state passed via location.state)
  useEffect(() => {
    let cancelled = false;
    const navState = location.state as any;
    if (navState?.aiGeneratedFlow && !animatedNavHandledRef.current) {
      animatedNavHandledRef.current = true;
      window.setTimeout(() => {
        if (!cancelled) {
          startLiveBuildRef.current({
            flow: navState.aiGeneratedFlow,
            triggers: Array.isArray(navState.aiGeneratedTriggers)
              ? navState.aiGeneratedTriggers
              : [],
            buildLog: Array.isArray(navState.aiBuildLog) ? navState.aiBuildLog : [],
          });
        }
      }, 120);
    }

    api.getPresets().then((list) => { if (!cancelled) setPresets(list); }).catch(() => {});

    if (botId !== 'demo') {
      api
        .getBotDetail(botId)
        .then((res) => {
          if (cancelled) return;
          setBot(res.bot);
          if (!navState?.aiGeneratedFlow) {
            const converted = flowGraphToRf(res.flow, stableDup, stableDel);
            setRfNodes(converted.nodes);
            setRfEdges(converted.edges);
            setTriggers(res.triggers || []);
            const firstMsg =
              res.flow.nodes.find((n) => n.type === 'message') || res.flow.nodes[0];
            if (firstMsg) setSelectedNodeId(firstMsg.id);
            window.setTimeout(() => fitViewRef.current({ duration: 280, padding: 0.18 }), 80);
          }
        })
        .catch(() => {});
    }

    api.getMyEmojis().then((myPacks) => {
      if (cancelled || myPacks.length === 0) return;
      setEmojiPacks((prev) => {
        const seen = new Set(myPacks.map((p) => p.name));
        return [...myPacks, ...prev.filter((p) => !seen.has(p.name))];
      });
    });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [botId]);

  const onConnect = useCallback(
    (conn: Connection) => {
      if (!conn.source || !conn.target || conn.source === conn.target) return;
      pushSnapshotToUndo();

      const srcRf = rfNodes.find((n) => n.id === conn.source);
      const handle = conn.sourceHandle || 'out';
      const defaultPort = srcRf
        ? getNodeOutputPorts({
            id: srcRf.id,
            type: srcRf.data.flowType,
            position: srcRf.position,
            data: srcRf.data.nodeData,
          }).find((p) => p.handle === handle)
        : undefined;
      const defaultColor = defaultPort?.color || '#E11D48';

      const newEdgeId = `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
      const nextEdge: DrendorRFEdge = {
        id: newEdgeId,
        type: 'drendorEdge',
        source: conn.source,
        sourceHandle: handle,
        target: conn.target,
        targetHandle: 'in',
        selected: true,
        data: {
          color: defaultColor,
          pathStyle: 'smoothstep',
          strokeWidth: 2.5,
          animated: false,
          label: '',
        },
      };

      setRfEdges((eds) => [
        ...eds
          .filter((e) => !(e.source === conn.source && (e.sourceHandle || 'out') === handle))
          .map((e) => ({ ...e, selected: false })),
        nextEdge,
      ]);
      setSelectedEdgeId(newEdgeId);
      setRightTab('inspector');
      setQuickAddMenu(null);
    },
    [rfNodes, pushSnapshotToUndo, setRfEdges]
  );

  // Drop arrow on empty space -> Open Quick-Add Block Menu right at cursor
  const onConnectEnd: OnConnectEnd = useCallback(
    (event, connectionState) => {
      if (connectionState.isValid) return;
      const fromNode = connectionState.fromNode;
      const fromHandle = connectionState.fromHandle;
      if (!fromNode || fromHandle?.type === 'target') return;

      const pt = 'changedTouches' in event ? event.changedTouches[0] : event;
      if (!pt) return;

      const flowPos = screenToFlowPosition({ x: pt.clientX, y: pt.clientY });
      setQuickAddMenu({
        clientX: Math.min(window.innerWidth - 280, pt.clientX),
        clientY: Math.min(window.innerHeight - 330, pt.clientY),
        flowX: Math.round(flowPos.x),
        flowY: Math.round(flowPos.y - 24),
        sourceNodeId: fromNode.id,
        sourceHandle: fromHandle?.id || 'out',
      });
    },
    [screenToFlowPosition]
  );

  const handleQuickAddBlockAndConnect = (type: FlowNodeType) => {
    if (!quickAddMenu) return;
    pushSnapshotToUndo();

    const created = createDefaultFlowNode(type, {
      x: quickAddMenu.flowX,
      y: quickAddMenu.flowY,
    });
    const srcRf = rfNodes.find((n) => n.id === quickAddMenu.sourceNodeId);
    const portInfo = srcRf
      ? getNodeOutputPorts({
          id: srcRf.id,
          type: srcRf.data.flowType,
          position: srcRf.position,
          data: srcRf.data.nodeData,
        }).find((p) => p.handle === quickAddMenu.sourceHandle)
      : undefined;

    const rfCreated: DrendorRFNode = {
      id: created.id,
      type: 'drendorBlock',
      position: created.position,
      selected: true,
      data: {
        flowType: created.type,
        nodeData: created.data,
        aiEntering: true,
        onDuplicateNode: stableDup,
        onDeleteNode: stableDel,
      },
    };

    const newEdge: DrendorRFEdge = {
      id: `e_${Date.now().toString(36)}`,
      type: 'drendorEdge',
      source: quickAddMenu.sourceNodeId,
      sourceHandle: quickAddMenu.sourceHandle,
      target: created.id,
      targetHandle: 'in',
      data: {
        color: portInfo?.color || '#E11D48',
        pathStyle: 'smoothstep',
        strokeWidth: 2.5,
        aiDrawing: true,
      },
    };

    setRfNodes((nds) => [...nds.map((x) => ({ ...x, selected: false })), rfCreated]);
    setRfEdges((eds) => [
      ...eds.filter(
        (e) =>
          !(
            e.source === quickAddMenu.sourceNodeId &&
            (e.sourceHandle || 'out') === quickAddMenu.sourceHandle
          )
      ),
      newEdge,
    ]);

    setSelectedNodeId(created.id);
    setSelectedEdgeId(null);
    setQuickAddMenu(null);
    setRightTab('inspector');
  };

  const addNodeAtPosition = useCallback(
    (
      type: FlowNodeType,
      position: { x: number; y: number },
      switchToInspector = false,
      autoConnectFrom?: { nodeId: string; handle: string; color: string }
    ) => {
      pushSnapshotToUndo();
      const created = createDefaultFlowNode(type, position);
      const rfCreated: DrendorRFNode = {
        id: created.id,
        type: 'drendorBlock',
        position: created.position,
        selected: true,
        data: {
          flowType: created.type,
          nodeData: created.data,
          aiEntering: true,
          onDuplicateNode: stableDup,
          onDeleteNode: stableDel,
        },
      };
      setRfNodes((nds) => [...nds.map((x) => ({ ...x, selected: false })), rfCreated]);
      if (autoConnectFrom) {
        const autoEdge: DrendorRFEdge = {
          id: `e_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          type: 'drendorEdge',
          source: autoConnectFrom.nodeId,
          sourceHandle: autoConnectFrom.handle,
          target: created.id,
          targetHandle: 'in',
          data: {
            color: autoConnectFrom.color || '#E11D48',
            pathStyle: 'smoothstep',
            strokeWidth: 2.5,
            aiDrawing: true,
          },
        };
        setRfEdges((eds) => [...eds, autoEdge]);
      }
      setSelectedNodeId(created.id);
      setSelectedEdgeId(null);
      if (switchToInspector) setRightTab('inspector');
    },
    [pushSnapshotToUndo, setRfNodes, setRfEdges, stableDup, stableDel]
  );

  const handleAddModuleClick = useCallback(
    (type: FlowNodeType) => {
      if (editorMode === 'simple') {
        const created = createDefaultFlowNode(type, {
          x: 420,
          y: 120 + rfNodes.length * 160,
        });
        const nextFlow = computeBfsAutoLayout({
          ...currentFlow,
          nodes: [...currentFlow.nodes, created],
        });
        loadFullFlowGraph(nextFlow, true);
        setSelectedNodeId(created.id);
        setSelectedEdgeId(null);
        return;
      }

      // Smart placement: place neatly to the right of currently selected node (and auto-connect if it has a free 'out' port)
      const selRf = rfNodes.find((n) => n.id === selectedNodeId);
      if (selRf) {
        const selPseudo: FlowNode = {
          id: selRf.id,
          type: selRf.data.flowType,
          position: selRf.position,
          data: selRf.data.nodeData,
        };
        const ports = getNodeOutputPorts(selPseudo);
        const freeOutPort =
          ports.length === 1 &&
          ports[0].handle === 'out' &&
          !rfEdges.some((e) => e.source === selRf.id && (e.sourceHandle || 'out') === 'out')
            ? ports[0]
            : undefined;

        let targetX = Math.round(selRf.position.x + 360);
        let targetY = Math.round(selRf.position.y);
        while (
          rfNodes.some(
            (n) => Math.abs(n.position.x - targetX) < 120 && Math.abs(n.position.y - targetY) < 90
          )
        ) {
          targetY += 170;
        }
        addNodeAtPosition(
          type,
          { x: targetX, y: targetY },
          false,
          freeOutPort
            ? { nodeId: selRf.id, handle: freeOutPort.handle, color: freeOutPort.color }
            : undefined
        );
        pushToast(`Добавлен модуль «${NODE_META[type].badge}»`);
        return;
      }

      const centerPos = screenToFlowPosition({
        x: Math.max(240, (window.innerWidth - (sidebarCollapsed ? 0 : 392)) * 0.5),
        y: window.innerHeight * 0.46,
      });
      const offset = (rfNodes.length % 5) * 28;
      addNodeAtPosition(
        type,
        {
          x: Math.round(centerPos.x - 147 + offset),
          y: Math.round(centerPos.y - 60 + offset),
        },
        false
      );
      pushToast(`Добавлен модуль «${NODE_META[type].badge}»`);
    },
    [
      editorMode,
      rfNodes,
      rfEdges,
      selectedNodeId,
      sidebarCollapsed,
      currentFlow,
      loadFullFlowGraph,
      screenToFlowPosition,
      addNodeAtPosition,
      pushToast,
    ]
  );

  const handleCanvasDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setIsDragOverCanvas(true);
  }, []);

  const handleCanvasDragLeave = useCallback((e: React.DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
      setIsDragOverCanvas(false);
    }
  }, []);

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOverCanvas(false);
      const rawType =
        e.dataTransfer.getData('application/drendor-node-type') ||
        e.dataTransfer.getData('text/plain');
      const type = rawType as FlowNodeType;
      if (!type || !NODE_META[type]) return;
      const flowPos = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addNodeAtPosition(
        type,
        {
          x: Math.round(flowPos.x - 147),
          y: Math.round(flowPos.y - 28),
        },
        false
      );
      pushToast(`Добавлен модуль «${NODE_META[type].badge}»`);
    },
    [screenToFlowPosition, addNodeAtPosition, pushToast]
  );

  const handleAutoLayout = (orientation: 'horizontal' | 'vertical' = 'horizontal') => {
    const laidOut = beautifyAndColorEdges(computeBfsAutoLayout(currentFlow, orientation));
    pushSnapshotToUndo();
    loadFullFlowGraph(laidOut, true);
    window.setTimeout(() => {
      fitView({ duration: 340, padding: orientation === 'vertical' ? 0.1 : 0.18 });
    }, 60);
    pushToast(
      orientation === 'vertical'
        ? 'Модули выстроены вертикально для телефона и стрелки раскрашены'
        : 'Модули и стрелки упорядочены, цвета веток обновлены'
    );
  };

  const handleBeautifyEdges = () => {
    const beautified = beautifyAndColorEdges(currentFlow);
    pushSnapshotToUndo();
    loadFullFlowGraph(beautified, true);
    pushToast('Стрелки раскрашены по веткам и сглажены');
  };

  const handleLoadPresetFlow = (preset: Preset) => {
    if (!preset.default_flow) {
      pushToast('У этой заготовки нет встроенного графа', 'info');
      return;
    }
    setPresetsPickerOpen(false);
    startLiveCanvasBuild({
      flow: preset.default_flow,
      triggers: [],
      buildLog: preset.default_flow.nodes.map(
        (n) => `Загружаем «${n.data.label || NODE_META[n.type]?.title || n.type}»`
      ),
    });
    pushToast(`Заготовка «${preset.name}» загружается на холст`);
  };

  const selectedNode = useMemo(
    () =>
      currentFlow.nodes.find((n) => n.id === selectedNodeId) ||
      currentFlow.nodes[0] ||
      null,
    [currentFlow.nodes, selectedNodeId]
  );

  const selectedEdge = useMemo(
    () =>
      selectedEdgeId
        ? currentFlow.edges.find((e) => e.id === selectedEdgeId) || null
        : null,
    [currentFlow.edges, selectedEdgeId]
  );

  const updateSelectedNodeData = (patch: Partial<FlowNode['data']>) => {
    if (!selectedNode) return;
    setDirty(true);
    setRfNodes((nds) =>
      nds.map((n) =>
        n.id === selectedNode.id
          ? {
              ...n,
              data: {
                ...n.data,
                nodeData: { ...n.data.nodeData, ...patch },
              },
            }
          : n
      )
    );
  };

  const updateEdgeById = (edgeId: string, patch: Partial<FlowEdge>) => {
    setDirty(true);
    setRfEdges((eds) =>
      eds.map((e) =>
        e.id === edgeId
          ? {
              ...e,
              data: {
                ...e.data,
                ...(patch.color !== undefined ? { color: patch.color } : {}),
                ...(patch.pathStyle !== undefined ? { pathStyle: patch.pathStyle } : {}),
                ...(patch.animated !== undefined ? { animated: patch.animated } : {}),
                ...(patch.label !== undefined ? { label: patch.label } : {}),
                ...(patch.strokeWidth !== undefined ? { strokeWidth: patch.strokeWidth } : {}),
              },
            }
          : e
      )
    );
  };

  const applyStyleToAllEdges = (pathStyle: EdgePathStyle, color?: string) => {
    pushSnapshotToUndo();
    setRfEdges((eds) =>
      eds.map((e) => ({
        ...e,
        data: {
          ...e.data,
          pathStyle,
          ...(color ? { color } : {}),
        },
      }))
    );
    pushToast('Стиль применён ко всем стрелкам');
  };

  const deleteEdgeById = (edgeId: string) => {
    pushSnapshotToUndo();
    setRfEdges((eds) => eds.filter((e) => e.id !== edgeId));
    setSelectedEdgeId(null);
  };

  const handleSaveFlow = async () => {
    if (botId === 'demo') {
      setDirty(false);
      pushToast('Демо-граф сохранён! Подключите токен в Панели для запуска в Telegram.');
      return;
    }
    setSaving(true);
    const t0 = performance.now();
    try {
      await api.saveBotFlow(botId, currentFlow);
      if (triggers.length > 0) {
        await api.saveBotTriggers(botId, triggers).catch(() => {});
      }
      const ms = Math.max(4, Math.round(performance.now() - t0));
      setDirty(false);
      pushToast(`Сохранено! @${bot?.username || ''} обновлён (${ms} мс)`);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка сохранения графа', 'error');
    } finally {
      setSaving(false);
    }
  };

  const emojiLookup = useMemo(() => {
    const map: Record<string, CustomEmojiItem> = {};
    for (const p of emojiPacks) {
      for (const em of p.emojis) map[em.custom_emoji_id] = em;
    }
    return map;
  }, [emojiPacks]);

  const handleLoadEmojiPack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emojiLink.trim()) return;
    setLoadingPack(true);
    try {
      const pack = await api.parseEmojiPack(emojiLink.trim());
      setEmojiPacks((prev) => [pack, ...prev.filter((p) => p.name !== pack.name)]);
      pushToast(`Пак «${pack.title}» загружен (${pack.emojis.length} эмодзи)`);
    } catch (err: any) {
      pushToast(err?.message || 'Ошибка загрузки эмодзи-пака', 'error');
    } finally {
      setLoadingPack(false);
    }
  };

  // Simulator dry-run fallback supporting all 14 blocks
  const simulateLocally = useCallback(
    (text?: string, callbackData?: string): SimulatedBotMessage[] => {
      let targetNode: FlowNode | undefined;

      if (callbackData?.startsWith('btn:sim_pay_paid:')) {
        const payNodeId = callbackData.slice('btn:sim_pay_paid:'.length);
        const edge = currentFlow.edges.find(
          (e) => e.source === payNodeId && e.sourceHandle === 'paid'
        );
        if (edge) targetNode = currentFlow.nodes.find((n) => n.id === edge.target);
        else return [{ text: 'Оплата подтверждена! Подключите ветку «Оплачено» к следующему кубику.' }];
      } else if (callbackData?.startsWith('btn:sim_pay_cancel:')) {
        const payNodeId = callbackData.slice('btn:sim_pay_cancel:'.length);
        const edge = currentFlow.edges.find(
          (e) => e.source === payNodeId && e.sourceHandle === 'cancel'
        );
        if (edge) targetNode = currentFlow.nodes.find((n) => n.id === edge.target);
        else return [{ text: 'Оплата отменена.' }];
      } else if (callbackData?.startsWith('btn:')) {
        const edge = currentFlow.edges.find((e) => e.sourceHandle === callbackData);
        if (edge) targetNode = currentFlow.nodes.find((n) => n.id === edge.target);
      } else if (text === '/start') {
        const start = currentFlow.nodes.find((n) => n.type === 'start');
        const edge = start ? currentFlow.edges.find((e) => e.source === start.id) : undefined;
        targetNode = edge
          ? currentFlow.nodes.find((n) => n.id === edge.target)
          : currentFlow.nodes.find((n) => n.type === 'message');
      } else if (text) {
        const matchedTr = triggers.find((tr) =>
          text.toLowerCase().includes(tr.keyword.toLowerCase())
        );
        if (matchedTr) {
          if (matchedTr.reply_text) return [{ text: matchedTr.reply_text }];
          targetNode = currentFlow.nodes.find((n) => n.id === matchedTr.target_node_id);
        }
        if (!targetNode) {
          targetNode =
            currentFlow.nodes.find((n) => n.type === 'ai') ||
            currentFlow.nodes.find((n) => n.type === 'message');
        }
      }

      if (!targetNode) return [{ text: '✅ Действие выполнено!' }];

      switch (targetNode.type) {
        case 'message':
          return [
            {
              text: targetNode.data.text || 'Сообщение',
              effect_id: targetNode.data.effect_id,
              buttons: targetNode.data.buttons || [],
            },
          ];
        case 'payment': {
          const providers: PaymentProviderId[] =
            targetNode.data.pay_providers && targetNode.data.pay_providers.length > 0
              ? targetNode.data.pay_providers
              : ['stars', 'cryptobot', 'xrocket'];
          const cryptoLabel = `${targetNode.data.crypto_amount || '2.5'} ${
            targetNode.data.crypto_asset || 'USDT'
          }`;
          const payButtons: FlowButton[] = [];
          if (providers.includes('stars')) {
            payButtons.push({
              id: `sim_pay_paid:${targetNode.id}`,
              text: `Telegram Stars · ${targetNode.data.stars_amount ?? 99} XTR`,
              kind: 'next',
            });
          }
          if (providers.includes('cryptobot')) {
            payButtons.push({
              id: `sim_pay_paid:${targetNode.id}`,
              text: `CryptoBot · ${cryptoLabel}`,
              kind: 'next',
            });
          }
          if (providers.includes('xrocket')) {
            payButtons.push({
              id: `sim_pay_paid:${targetNode.id}`,
              text: `xRocket · ${cryptoLabel}`,
              kind: 'next',
            });
          }
          if (providers.includes('sbp')) {
            payButtons.push({
              id: `sim_pay_paid:${targetNode.id}`,
              text: `СБП / Platega · ${targetNode.data.rub_amount ?? 199} ₽`,
              kind: 'next',
            });
          }
          payButtons.push({
            id: `sim_pay_paid:${targetNode.id}`,
            text: 'Симулировать успешную оплату →',
            kind: 'next',
          });
          payButtons.push({
            id: `sim_pay_cancel:${targetNode.id}`,
            text: 'Отмена оплаты',
            kind: 'next',
          });
          return [
            {
              text: `<b>Счёт на оплату: ${targetNode.data.product_title || 'Товар'}</b>\n${
                targetNode.data.product_desc || ''
              }\nСумма: <b>${targetNode.data.stars_amount ?? 99} ⭐</b> · <b>${cryptoLabel}</b> · <b>${
                targetNode.data.rub_amount ?? 199
              } ₽</b>`,
              buttons: payButtons,
            },
          ];
        }
        case 'delivery': {
          const sampleCode = targetNode.data.stock_items?.[0] || 'VIP-CODE-2026';
          return [
            {
              text: (targetNode.data.delivery_text || '🎁 Ваш товар: <code>{item}</code>').replace(
                /\{item\}/g,
                sampleCode
              ),
            },
          ];
        }
        case 'delay':
          return [
            {
              text: `⏱ <i>Пауза воронки ${targetNode.data.delay_seconds ?? 5} сек («печатает...»)</i>`,
            },
          ];
        case 'tag_crm':
          return [
            {
              text: `🏷 Присвоен тег <b>${targetNode.data.add_tag || 'VIP'}</b> (+${
                targetNode.data.points_delta ?? 15
              } баллов).\nРеф-ссылка: <code>https://t.me/${
                bot?.username || 'bot'
              }?start=ref_777</code>`,
            },
          ];
        case 'random':
          return [{ text: `🎲 Рулетка прокручена (шанс ${targetNode.data.chance_percent ?? 25}%)!` }];
        case 'webhook':
          return [{ text: '🌐 Заявка отправлена администратору!' }];
        case 'condition':
          return [{ text: `🔀 Условие «${targetNode.data.label || 'Условие'}» проверено!` }];
        case 'input':
          return [{ text: targetNode.data.prompt_text || '✍️ Напишите ваш ответ:' }];
        case 'anon_hub':
          return [{ text: targetNode.data.intro_text || '🕵️ Отправьте анонимный вопрос:' }];
        case 'db_action':
          return [
            {
              text: `🗄 <b>База данных (${targetNode.data.db_table || 'submissions'}):</b> операция <code>${
                targetNode.data.db_op || 'insert'
              }</code> → <code>{${targetNode.data.result_var || 'db_result'}}</code>`,
            },
          ];
        case 'channel_post':
          return [
            {
              text:
                targetNode.data.post_mode === 'direct'
                  ? `📢 Опубликовано в канал <b>${targetNode.data.channel_target || '@channel'}</b>!`
                  : `🛡 Отправлено в очередь предложки <b>${
                      targetNode.data.channel_target || '@channel'
                    }</b>.`,
            },
          ];
        case 'ai':
          return [
            {
              text: `🤖 <b>ИИ-Консультант${
                targetNode.data.ai_model ? ` (${targetNode.data.ai_model})` : ''
              }:</b> Принял вопрос «${text || ''}». ${
                targetNode.data.knowledge_base || 'Готов помочь 24/7!'
              }`,
            },
          ];
        default:
          return [{ text: 'Готово!' }];
      }
    },
    [currentFlow, triggers, bot?.username]
  );

  const sendSimTurn = useCallback(
    async (payload: { text?: string; callback_data?: string; labelForUser?: string }) => {
      const userBubbleText =
        payload.labelForUser || payload.text || payload.callback_data || '/start';
      setChatLog((prev) => [
        ...prev,
        { id: `u_${Date.now()}`, role: 'user', text: userBubbleText },
      ]);
      setSimRunning(true);

      try {
        if (botId === 'demo') {
          const local = simulateLocally(payload.text, payload.callback_data);
          setChatLog((prev) => [
            ...prev,
            ...local.map((r, i) => ({
              id: `b_${Date.now()}_${i}`,
              role: 'bot' as const,
              text: r.text,
              effect_id: r.effect_id,
              buttons: r.buttons,
            })),
          ]);
          return;
        }

        if (dirty) {
          await api.saveBotFlow(botId, currentFlow);
          setDirty(false);
        }
        const replies = await api.simulateBot(botId, {
          text: payload.text,
          callback_data: payload.callback_data,
          from_name: 'Алексей',
        });
        const finalReplies =
          replies.length > 0 ? replies : simulateLocally(payload.text, payload.callback_data);
        setChatLog((prev) => [
          ...prev,
          ...finalReplies.map((r, idx) => ({
            id: `b_${Date.now()}_${idx}`,
            role: 'bot' as const,
            text: r.text,
            effect_id: r.effect_id,
            buttons: r.buttons,
            ad_footer: r.ad_footer,
          })),
        ]);
      } catch {
        const fb = simulateLocally(payload.text, payload.callback_data);
        setChatLog((prev) => [
          ...prev,
          ...fb.map((r, idx) => ({
            id: `b_${Date.now()}_${idx}`,
            role: 'bot' as const,
            text: r.text,
            effect_id: r.effect_id,
            buttons: r.buttons,
          })),
        ]);
      } finally {
        setSimRunning(false);
      }
    },
    [botId, dirty, currentFlow, simulateLocally]
  );

  useEffect(() => {
    if (rightTab === 'simulator' && chatLog.length === 0) {
      sendSimTurn({ text: '/start' });
    }
  }, [rightTab, chatLog.length, sendSimTurn]);

  const presetsWithFlow = useMemo(
    () => presets.filter((p) => Boolean(p.default_flow)),
    [presets]
  );

  const filteredPickerPresets = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    const list = presetsWithFlow.length > 0 ? presetsWithFlow : presets;
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [presets, presetsWithFlow, presetSearch]);

  const isBuildingOnCanvas = Boolean(liveBuildStatus && !liveBuildStatus.done);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* ================================================================= */}
      {/* 1. ULTRA-CLEAN 54px TOP HEADER (ONLY 4 CALM ITEMS!)               */}
      {/* ================================================================= */}
      <header
        className="apple-glass"
        style={{
          height: 54,
          padding: '0 16px',
          border: 'none',
          borderBottom: '0.5px solid var(--separator)',
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          gap: 12,
          zIndex: 40,
          flexShrink: 0,
        }}
      >
        {/* Left: ← Панель + @botname with subtle status dot */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Link
            to="/panel"
            className="btn-pill btn-glass btn-pill-sm"
            style={{ minHeight: 34, padding: '0 12px', fontSize: 12.5 }}
          >
            <ArrowLeft size={14} /> Панель
          </Link>

          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              minWidth: 0,
            }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: '50%',
                background: dirty ? '#f59e0b' : '#10b981',
                flexShrink: 0,
              }}
              title={dirty ? 'Есть несохранённые изменения' : 'Синхронизировано'}
            />
            <span
              style={{
                fontWeight: 750,
                fontSize: 13.5,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {bot ? `@${bot.username}` : 'Конструктор'}
            </span>
          </div>
        </div>

        {/* Center: Apple Segmented Mode Toggle (Холст | По шагам) */}
        <div className="apple-segmented apple-segmented--pill" role="group" aria-label="Режим редактора">
          <button
            type="button"
            className="apple-segmented-btn"
            aria-pressed={editorMode === 'canvas'}
            onClick={() => setEditorMode('canvas')}
            style={{ minHeight: 30, padding: '0 14px', fontSize: 12.5 }}
          >
            <Workflow size={13.5} /> Холст
          </button>
          <button
            type="button"
            className="apple-segmented-btn"
            aria-pressed={editorMode === 'simple'}
            onClick={() => setEditorMode('simple')}
            style={{ minHeight: 30, padding: '0 14px', fontSize: 12.5 }}
          >
            <ListChecks size={13.5} /> По шагам
          </button>
        </div>

        {/* Right: Заготовки (18) picker + Primary Crimson Сохранить */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 8,
            position: 'relative',
          }}
        >
          <button
            type="button"
            onClick={() => {
              setPresetsPickerOpen((v) => !v);
            }}
            className={`btn-pill ${presetsPickerOpen ? 'btn-soft' : 'btn-glass'} btn-pill-sm`}
            style={{ minHeight: 34, padding: '0 13px', fontSize: 12.5 }}
          >
            <span>Заготовки ({presets.length})</span>
            <ChevronDown size={14} />
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={handleSaveFlow}
            className="btn-pill btn-crimson btn-pill-sm"
            style={{ height: 34, padding: '0 15px', fontSize: 12.5 }}
          >
            <Save size={14} />
            <span>{saving ? 'Сохраняем...' : dirty ? 'Сохранить •' : 'Сохранить'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? 'Показать правую панель' : 'Свернуть правую панель'}
            aria-label={sidebarCollapsed ? 'Показать правую панель' : 'Свернуть правую панель'}
            className="apple-icon-btn"
            style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
          >
            {sidebarCollapsed ? <PanelRightOpen size={15} /> : <PanelRightClose size={15} />}
          </button>

          {/* Redesigned Categorized Template Picker Modal (Desktop + Mobile Sheet) */}
          {presetsPickerOpen && (
            <div
              className="modal-backdrop"
              style={{ zIndex: 130 }}
              onClick={() => setPresetsPickerOpen(false)}
            >
              <div
                className="adm-panel tpl-picker-modal"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="adm-panel-head">
                  <div>
                    <h2>Выбор шаблона ({presets.length})</h2>
                    <p>Выберите готовый сценарий — он сразу разложится на холсте с цветными стрелками.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPresetsPickerOpen(false)}
                    className="apple-icon-btn"
                    aria-label="Закрыть выбор шаблонов"
                    style={{ width: 34, height: 34, minWidth: 34, minHeight: 34 }}
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="tpl-picker-toolbar">
                  <div className="tpl-picker-search">
                    <Search size={14} color="var(--label-3)" />
                    <input
                      placeholder="Поиск шаблона (магазин, VPN, ИИ, предложка)..."
                      value={presetSearch}
                      onChange={(e) => setPresetSearch(e.target.value)}
                    />
                  </div>
                  <div className="tpl-picker-cats">
                    {[
                      { id: 'all', label: 'Все' },
                      { id: 'sales', label: 'Продажи' },
                      { id: 'channels', label: 'Каналы' },
                      { id: 'ai', label: 'ИИ и саппорт' },
                      { id: 'funnels', label: 'Воронки' },
                    ].map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setPresetCategory(c.id)}
                        className={`tpl-cat-chip ${presetCategory === c.id ? 'is-active' : ''}`}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="tpl-picker-grid">
                  {filteredPickerPresets
                    .filter((p) => {
                      if (presetCategory === 'all') return true;
                      const hay = `${p.id} ${p.name} ${p.description} ${p.category || ''}`.toLowerCase();
                      if (presetCategory === 'sales') return /шоп|маг|оплат|vpn|автовыд|клуб|продаж/.test(hay);
                      if (presetCategory === 'channels') return /канал|предлож|отзыв|пост|модер/.test(hay);
                      if (presetCategory === 'ai') return /ии|ai|поддерж|консульт|чат/.test(hay);
                      if (presetCategory === 'funnels') return /воронк|рефер|анон|рулетк|анкет|розыгр/.test(hay);
                      return true;
                    })
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleLoadPresetFlow(p)}
                        className="tpl-picker-card"
                      >
                        <div className="tpl-picker-card-top">
                          <strong>{p.name}</strong>
                          <span className="adm-mono-tag tabular-nums">
                            {p.default_flow?.nodes.length || 4} бл.
                          </span>
                        </div>
                        <p>{p.description}</p>
                      </button>
                    ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* ================================================================= */}
      {/* 2. MAIN WORKSPACE: FULL-BLEED CANVAS + 440px RIGHT IDE PANEL      */}
      {/* ================================================================= */}
      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        {/* CENTER: @XYFLOW/REACT CANVAS OR SIMPLE STEP-BY-STEP MODE */}
        {editorMode === 'canvas' ? (
          <div
            className={`studio-canvas-dropzone ${isDragOverCanvas ? 'drag-over' : ''}`}
            onDragOver={handleCanvasDragOver}
            onDragLeave={handleCanvasDragLeave}
            onDrop={handleCanvasDrop}
            style={{ flex: 1, position: 'relative', minWidth: 0 }}
          >
            {/* LIVE STEP-BY-STEP AI BUILD BANNER */}
            {liveBuildStatus && (
              <div className="studio-build-banner">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    marginBottom: liveBuildStatus.done ? 0 : 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    {liveBuildStatus.done ? (
                      <CheckCircle2 size={16} color="#10b981" style={{ flexShrink: 0 }} />
                    ) : (
                      <Sparkles size={16} color="#e11d48" style={{ flexShrink: 0 }} />
                    )}
                    <span
                      style={{
                        fontSize: 12.5,
                        fontWeight: 750,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {liveBuildStatus.done
                        ? liveBuildStatus.label
                        : `ИИ собирает бота: шаг ${liveBuildStatus.current} / ${liveBuildStatus.total} — ${liveBuildStatus.label}`}
                    </span>
                  </div>

                  {liveBuildStatus.done ? (
                    <button
                      type="button"
                      onClick={() => {
                        setLiveBuildStatus(null);
                        setRightTab('simulator');
                      }}
                      className="btn-pill btn-crimson btn-pill-sm"
                      style={{ height: 28, padding: '0 11px', fontSize: 11.5 }}
                    >
                      <KubaiIcon name="ui-test" size={14} />
                      <span>Открыть Тест</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        if (pendingFinalBuildRef.current) {
                          finishBuildImmediately(
                            pendingFinalBuildRef.current.flow,
                            pendingFinalBuildRef.current.triggers,
                            buildRunIdRef.current
                          );
                        }
                      }}
                      style={{
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--ink-muted)',
                        fontSize: 11.5,
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      Пропустить
                    </button>
                  )}
                </div>

                {!liveBuildStatus.done && (
                  <div
                    style={{
                      height: 5,
                      borderRadius: 999,
                      background: 'rgba(225, 29, 72, 0.16)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${Math.max(
                          6,
                          Math.round(
                            (liveBuildStatus.current / Math.max(1, liveBuildStatus.total)) * 100
                          )
                        )}%`,
                        height: '100%',
                        borderRadius: 999,
                        background: 'linear-gradient(90deg, #c80e32, #ff385c)',
                        transition: 'width 0.24s ease',
                      }}
                    />
                  </div>
                )}
              </div>
            )}

            {/* SLIM FLOATING ARROW COLOR BAR AT TOP-CENTER WHEN AN ARROW IS SELECTED */}
            {selectedEdge && !liveBuildStatus && (
              <div
                style={{
                  position: 'absolute',
                  top: 14,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  zIndex: 25,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-md)',
                  borderRadius: 999,
                  padding: '6px 12px',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  {ARROW_COLOR_PRESETS.slice(0, 6).map((sw) => {
                    const active =
                      (selectedEdge.color || '#E11D48').toLowerCase() === sw.hex.toLowerCase();
                    return (
                      <button
                        key={sw.hex}
                        type="button"
                        title={sw.name}
                        onClick={() => updateEdgeById(selectedEdge.id, { color: sw.hex })}
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: '50%',
                          background: sw.hex,
                          border: active ? '2.5px solid var(--ink)' : '2px solid #ffffff',
                          cursor: 'pointer',
                        }}
                      />
                    );
                  })}
                </div>

                <div className="studio-dock-sep" />

                <button
                  type="button"
                  onClick={() =>
                    updateEdgeById(selectedEdge.id, { animated: !selectedEdge.animated })
                  }
                  className="studio-dock-btn"
                  style={{ height: 26, padding: '0 8px', fontSize: 11.5 }}
                >
                  <Zap size={12} color={selectedEdge.animated ? '#10b981' : 'var(--ink-muted)'} />
                  Поток
                </button>

                <button
                  type="button"
                  onClick={() => deleteEdgeById(selectedEdge.id)}
                  className="studio-dock-btn"
                  style={{ height: 26, width: 26, padding: 0, color: '#e11d48' }}
                  title="Удалить стрелку"
                >
                  <Trash2 size={13.5} />
                </button>
              </div>
            )}

            <ReactFlow
              nodes={rfNodes}
              edges={rfEdges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              onNodesChange={(changes) => {
                onNodesChange(changes);
                for (const ch of changes) {
                  if (ch.type === 'position' && ch.dragging) setDirty(true);
                }
              }}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              onConnectEnd={onConnectEnd}
              onNodeClick={(_, node) => {
                setSelectedNodeId(node.id);
                setSelectedEdgeId(null);
                setQuickAddMenu(null);
                setPresetsPickerOpen(false);
                setSidebarCollapsed(false);
                setRightTab('inspector');
              }}
              onEdgeClick={(ev, edge) => {
                ev.stopPropagation();
                setSelectedEdgeId(edge.id);
                setQuickAddMenu(null);
                setPresetsPickerOpen(false);
                setSidebarCollapsed(false);
                setRightTab('inspector');
              }}
              onPaneClick={() => {
                setSelectedEdgeId(null);
                setQuickAddMenu(null);
                setPresetsPickerOpen(false);
              }}
              connectionLineType={ConnectionLineType.SmoothStep}
              connectionLineStyle={{ stroke: '#e11d48', strokeWidth: 2.5 }}
              connectionRadius={36}
              snapToGrid
              snapGrid={[16, 16]}
              fitView
              fitViewOptions={{ padding: 0.18 }}
              minZoom={0.35}
              maxZoom={1.6}
            >
              <Background
                variant={BackgroundVariant.Dots}
                gap={22}
                size={1.3}
                color={theme === 'dark' ? 'rgba(194,218,255,0.16)' : 'rgba(13,22,31,0.14)'}
              />
              <MiniMap
                pannable
                zoomable
                style={{ width: 150, height: 96 }}
                nodeColor={(n) => {
                  const ft = (n.data as DrendorRFNode['data'])?.flowType || 'message';
                  return ft === 'start' || n.selected ? '#e11d48' : '#64748B';
                }}
              />
            </ReactFlow>

            {/* QUIET BOTTOM-CENTER FLOATING PILL DOCK */}
            <div className="studio-bottom-dock">
              <button
                type="button"
                disabled={pastRef.current.length === 0}
                onClick={handleUndo}
                className="studio-dock-btn"
                title="Отменить (Ctrl+Z)"
              >
                <Undo2 size={14} />
              </button>
              <button
                type="button"
                disabled={futureRef.current.length === 0}
                onClick={handleRedo}
                className="studio-dock-btn"
                title="Повторить (Ctrl+Y)"
              >
                <Redo2 size={14} />
              </button>

              <div className="studio-dock-sep" />

              <button
                type="button"
                onClick={() => handleAutoLayout('horizontal')}
                className="studio-dock-btn"
                title="Упорядочить модули и стрелки (горизонтально)"
              >
                <LayoutGrid size={14} />
                <span>Раскладка</span>
              </button>

              <button
                type="button"
                onClick={() => handleAutoLayout('vertical')}
                className="studio-dock-btn"
                title="Упорядочить модули вертикально для телефона"
              >
                <Smartphone size={14} />
                <span>Телефон</span>
              </button>

              <button
                type="button"
                onClick={handleBeautifyEdges}
                className="studio-dock-btn"
                title="Раскрасить стрелки по веткам и сгладить"
              >
                <Palette size={14} />
                <span>Стрелки</span>
              </button>

              <button
                type="button"
                onClick={() => zoomOut({ duration: 180 })}
                className="studio-dock-btn"
                title="Уменьшить"
              >
                <Minus size={14} />
              </button>
              <button
                type="button"
                onClick={() => fitView({ duration: 300, padding: 0.18 })}
                className="studio-dock-btn"
                title="Вписать весь сценарий"
              >
                <Maximize2 size={13.5} />
              </button>
              <button
                type="button"
                onClick={() => zoomIn({ duration: 180 })}
                className="studio-dock-btn"
                title="Увеличить"
              >
                <Plus size={14} />
              </button>

              <div className="studio-dock-sep" />

              {flowHealth.ok ? (
                <span
                  title="Все обязательные ветки подключены"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '0 8px',
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: '#059669',
                  }}
                >
                  <CheckCircle2 size={13.5} /> ОК
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() => setHighlightWarnings((v) => !v)}
                  className="studio-dock-btn"
                  style={{
                    color: '#d97706',
                    background: highlightWarnings ? 'rgba(245, 158, 11, 0.15)' : 'transparent',
                  }}
                  title="Подсветить неподключённые кнопки на холсте"
                >
                  <AlertTriangle size={13.5} />
                  <span>{flowHealth.unconnectedCount}</span>
                </button>
              )}

              <span className="studio-dock-sep" />

              <button
                type="button"
                onClick={() => {
                  const blob = new Blob(
                    [JSON.stringify({ version: 'drendor-v4', bot: bot?.username || botId, flow: currentFlow }, null, 2)],
                    { type: 'application/json' }
                  );
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${bot?.username || 'drendor_bot'}_flow.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                  pushToast('Схема бота экспортирована в JSON');
                }}
                className="studio-dock-btn"
                title="Экспорт схемы в .json (бэкап / перенос)"
              >
                <Download size={13.5} />
              </button>

              <label
                className="studio-dock-btn"
                title="Импорт схемы из .json"
                style={{ cursor: 'pointer' }}
              >
                <Upload size={13.5} />
                <input
                  type="file"
                  accept=".json,application/json"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (!f) return;
                    try {
                      const raw = JSON.parse(await f.text());
                      const fg = raw?.flow?.nodes ? raw.flow : raw?.nodes ? raw : null;
                      if (!fg || !Array.isArray(fg.nodes) || fg.nodes.length === 0) {
                        pushToast('Некорректный JSON-файл схемы', 'error');
                        return;
                      }
                      loadFullFlowGraph({ nodes: fg.nodes, edges: Array.isArray(fg.edges) ? fg.edges : [] }, true);
                      pushToast(`Импортировано ${fg.nodes.length} блоков из ${f.name}`);
                    } catch {
                      pushToast('Ошибка чтения JSON схемы', 'error');
                    }
                  }}
                />
              </label>

              <button
                type="button"
                onClick={toggleTheme}
                className="studio-dock-btn"
                title="Переключить тему"
              >
                {theme === 'light' ? <Moon size={14} /> : <Sun size={14} />}
              </button>
            </div>

            {/* QUICK-ADD POPUP MENU WHEN DROPPING ARROW ON EMPTY CANVAS */}
            {quickAddMenu && (
              <div
                style={{
                  position: 'fixed',
                  left: quickAddMenu.clientX,
                  top: quickAddMenu.clientY,
                  zIndex: 120,
                  width: 268,
                  padding: 12,
                  borderRadius: 18,
                  background: 'var(--bg-elevated)',
                  border: '1px solid var(--border-strong)',
                  boxShadow: 'var(--shadow-lg)',
                }}
              >
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: 'var(--crimson-600)',
                    marginBottom: 8,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                  }}
                >
                  <span>Создать и подключить:</span>
                  <button
                    type="button"
                    onClick={() => setQuickAddMenu(null)}
                    style={{
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                      color: 'var(--ink-muted)',
                    }}
                  >
                    <X size={14} />
                  </button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                  {QUICK_ADD_TYPES.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => handleQuickAddBlockAndConnect(t)}
                      style={{
                        padding: '7px 8px',
                        borderRadius: 10,
                        border: '1px solid var(--border)',
                        background: 'var(--bg-muted)',
                        color: 'var(--ink)',
                        fontSize: 12,
                        fontWeight: 700,
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                      }}
                    >
                      <KubaiIcon name={getModuleIconName(t)} size={15} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {NODE_META[t].badge}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <SimpleStepsEditor
            flow={currentFlow}
            selectedNodeId={selectedNodeId}
            onSelectNode={(id) => {
              setSelectedNodeId(id);
              setSelectedEdgeId(null);
              setRightTab('inspector');
            }}
            onChangeFlow={(next) => loadFullFlowGraph(next, true)}
          />
        )}

        {/* ================================================================= */}
        {/* 3. COLLAPSIBLE RIGHT IDE SIDEBAR (392px, REFRACTIVE LIQUID GLASS) */}
        {/* ================================================================= */}
        <aside
          className={`glass-panel studio-right-aside ${sidebarCollapsed ? 'is-collapsed' : 'is-open'}`}
          style={{
            width: sidebarCollapsed ? 0 : 392,
            flexShrink: 0,
            borderLeft: sidebarCollapsed ? 'none' : '0.5px solid var(--separator)',
            display: 'flex',
            flexDirection: 'column',
            minHeight: 0,
            overflow: 'hidden',
            transition: 'width 0.22s var(--ease-spring)',
            zIndex: 45,
          }}
        >
          {/* Clean 4-Tab Underline Header: Модули | ИИ-Чат | Кубик/Стрелка | Тест */}
          <nav className="adm-tabs adm-tabs--sidebar" role="tablist" aria-label="Панель студии">
            {(
              [
                { id: 'modules' as const, label: 'Модули' },
                { id: 'copilot' as const, label: 'ИИ-Чат' },
                { id: 'inspector' as const, label: selectedEdge ? 'Стрелка' : 'Кубик' },
                { id: 'simulator' as const, label: 'Тест' },
              ] as const
            ).map((tab) => {
              const active = rightTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  className={`adm-tab ${active ? 'is-active' : ''}`}
                  onClick={() => setRightTab(tab.id)}
                >
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* TAB 1: CATEGORIZED DRAG-AND-DROP MODULES PANEL */}
          {rightTab === 'modules' && (
            <ModulesPanel onAddModule={handleAddModuleClick} editorMode={editorMode} />
          )}

          {/* TAB 2: CURSOR-STYLE AI COPILOT (stays mounted so chat & plan NEVER reset on tab switch!) */}
          <div
            style={{
              flex: 1,
              minHeight: 0,
              display: rightTab === 'copilot' ? 'flex' : 'none',
              flexDirection: 'column',
            }}
          >
            <CopilotSidebar
              botId={botId}
              currentFlow={currentFlow}
              isBuildingOnCanvas={isBuildingOnCanvas}
              onStartLiveCanvasBuild={startLiveCanvasBuild}
              onOpenSimulatorTab={() => {
                setChatLog([]);
                setRightTab('simulator');
              }}
            />
          </div>

          {/* TAB 2: 3-SUBTAB INSPECTOR (Текст | Настройки | Эмодзи OR 🎨 Стрелка) */}
          {rightTab === 'inspector' && (
            <NodeAndEdgeInspector
              botName={bot?.name || bot?.username}
              selectedNode={selectedNode}
              selectedEdge={selectedEdge}
              onClearSelectedEdge={() => setSelectedEdgeId(null)}
              onUpdateNodeData={updateSelectedNodeData}
              onDuplicateNode={stableDup}
              onDeleteNode={stableDel}
              onUpdateEdge={updateEdgeById}
              onApplyStyleToAllEdges={applyStyleToAllEdges}
              onDeleteEdge={deleteEdgeById}
              emojiPacks={emojiPacks}
              emojiLookup={emojiLookup}
              emojiLink={emojiLink}
              setEmojiLink={setEmojiLink}
              loadingPack={loadingPack}
              onLoadEmojiPack={handleLoadEmojiPack}
            />
          )}

          {/* TAB 3: FULL-HEIGHT DARK TELEGRAM SIMULATOR */}
          {rightTab === 'simulator' && (
            <div
              style={{
                flex: 1,
                display: 'flex',
                flexDirection: 'column',
                background: '#140e11',
                color: '#f9f5f6',
                minHeight: 0,
              }}
            >
              <div
                style={{
                  padding: '11px 16px',
                  background: '#141114',
                  borderBottom: '1px solid rgba(255,255,255,0.09)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <div
                    style={{
                      width: 32,
                      height: 32,
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #e11d48, #880b23)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: 13,
                    }}
                  >
                    ✦
                  </div>
                  <div>
                    <div style={{ fontSize: 13.5, fontWeight: 750 }}>
                      @{bot?.username || 'demo_bot'}
                    </div>
                    <div style={{ fontSize: 11, color: '#34d399' }}>● Симулятор 14 модулей</div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    onClick={() => sendSimTurn({ text: '/start' })}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      border: '1px solid rgba(255,255,255,0.16)',
                      background: 'rgba(255,255,255,0.08)',
                      color: '#ffffff',
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    /start
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatLog([])}
                    style={{
                      padding: '4px 10px',
                      borderRadius: 999,
                      border: '1px solid rgba(255,255,255,0.12)',
                      background: 'transparent',
                      color: 'rgba(255,255,255,0.7)',
                      fontSize: 11.5,
                      cursor: 'pointer',
                    }}
                  >
                    Очистить
                  </button>
                </div>
              </div>

              <div
                style={{
                  flex: 1,
                  overflowY: 'auto',
                  padding: 16,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                {chatLog.map((turn) =>
                  turn.role === 'user' ? (
                    <div
                      key={turn.id}
                      style={{
                        alignSelf: 'flex-end',
                        maxWidth: '82%',
                        padding: '8px 13px',
                        borderRadius: '16px 16px 4px 16px',
                        background: '#c8102e',
                        color: '#ffffff',
                        fontSize: 13.5,
                      }}
                    >
                      {turn.text}
                    </div>
                  ) : (
                    <div key={turn.id} style={{ alignSelf: 'flex-start', maxWidth: '90%' }}>
                      <div
                        style={{
                          padding: '11px 14px',
                          borderRadius: '16px 16px 16px 4px',
                          background: '#24191e',
                          border: '1px solid rgba(255,255,255,0.08)',
                          fontSize: 13.5,
                          lineHeight: 1.5,
                        }}
                      >
                        {turn.effect_id && TG_EFFECTS[turn.effect_id] && (
                          <div style={{ fontSize: 11, color: '#fda4af', fontWeight: 700, marginBottom: 4 }}>
                            Эффект: {TG_EFFECTS[turn.effect_id].label}
                          </div>
                        )}
                        <RichTelegramText html={turn.text} emojiLookup={emojiLookup} />
                        {turn.ad_footer && (
                          <div
                            style={{
                              marginTop: 8,
                              paddingTop: 8,
                              borderTop: '1px dashed rgba(255,255,255,0.15)',
                              fontSize: 11.5,
                              color: '#fbbf24',
                            }}
                          >
                            {turn.ad_footer}
                          </div>
                        )}
                      </div>

                      {turn.buttons && turn.buttons.length > 0 && (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginTop: 5 }}>
                          {turn.buttons.map((b) => {
                            const em = b.icon_custom_emoji_id ? emojiLookup[b.icon_custom_emoji_id] : undefined;
                            const btnBg =
                              b.style === 'primary'
                                ? 'rgba(0, 141, 242, 0.88)'
                                : b.style === 'success'
                                ? 'rgba(48, 209, 88, 0.82)'
                                : b.style === 'danger'
                                ? 'rgba(225, 29, 72, 0.88)'
                                : 'rgba(255,255,255,0.11)';
                            return (
                              <button
                                key={b.id}
                                type="button"
                                onClick={() => {
                                  if (b.kind === 'url' || b.kind === 'webapp') {
                                    if (b.url) window.open(b.url, '_blank');
                                    else pushToast('Укажите URL для кнопки в настройках кубика', 'info');
                                    return;
                                  }
                                  sendSimTurn({
                                    callback_data: `btn:${b.id}`,
                                    labelForUser: b.text,
                                  });
                                }}
                                style={{
                                  padding: '8px 12px',
                                  borderRadius: 10,
                                  border: '1px solid rgba(255,255,255,0.14)',
                                  background: btnBg,
                                  color: '#ffffff',
                                  fontSize: 12.5,
                                  fontWeight: 650,
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  gap: 6,
                                }}
                              >
                                {em?.thumb_url ? (
                                  <img
                                    src={em.thumb_url}
                                    alt={em.emoji}
                                    style={{ width: 16, height: 16, objectFit: 'contain' }}
                                  />
                                ) : b.icon_emoji ? (
                                  <span>{b.icon_emoji}</span>
                                ) : null}
                                <span>{b.text}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )
                )}

                {simRunning && (
                  <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.55)' }}>
                    Бот печатает...
                  </div>
                )}
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!simInput.trim()) return;
                  const txt = simInput.trim();
                  setSimInput('');
                  sendSimTurn({ text: txt });
                }}
                style={{
                  padding: 10,
                  background: '#1e1519',
                  borderTop: '1px solid rgba(255,255,255,0.08)',
                  display: 'flex',
                  gap: 8,
                }}
              >
                <input
                  value={simInput}
                  onChange={(e) => setSimInput(e.target.value)}
                  placeholder="Написать боту (напр. прайс)..."
                  style={{
                    flex: 1,
                    borderRadius: 999,
                    border: '1px solid rgba(255,255,255,0.14)',
                    background: '#140e11',
                    color: '#ffffff',
                    padding: '9px 14px',
                    fontSize: 13,
                    outline: 'none',
                  }}
                />
                <button
                  type="submit"
                  className="btn-pill btn-crimson"
                  style={{ width: 40, height: 40, padding: 0 }}
                  aria-label="Отправить"
                >
                  <Send size={15} />
                </button>
              </form>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

export const StudioPage: React.FC = () => (
  <ReactFlowProvider>
    <StudioInner />
  </ReactFlowProvider>
);
