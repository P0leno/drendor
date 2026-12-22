import React, { useEffect } from 'react';
import { Handle, Node, NodeProps, Position, useUpdateNodeInternals } from '@xyflow/react';
import { Copy, Trash2 } from 'lucide-react';
import { FlowNode, FlowNodeData, FlowNodeType, PaymentProviderId } from '../../api/types';
import { getModuleIconName, getPaymentIconName, KubaiIcon } from '../KubaiIcon';
import { getNodeOutputPorts, getNodeSummarySnippet, NODE_META } from './flowMeta';

export interface DrendorRFNodeData extends Record<string, unknown> {
  flowType: FlowNodeType;
  nodeData: FlowNodeData;
  highlightUnconnected?: boolean;
  unconnectedHandles?: string[];
  aiEntering?: boolean;
  onDuplicateNode?: (id: string) => void;
  onDeleteNode?: (id: string) => void;
}

export type DrendorRFNode = Node<DrendorRFNodeData, 'drendorBlock'>;

export const DrendorCustomNode: React.FC<NodeProps<DrendorRFNode>> = ({
  id,
  data,
  selected,
}) => {
  const updateNodeInternals = useUpdateNodeInternals();

  const pseudoFlowNode: FlowNode = {
    id,
    type: data.flowType,
    position: { x: 0, y: 0 },
    data: data.nodeData,
  };

  const meta = NODE_META[data.flowType] || NODE_META.message;
  const ports = getNodeOutputPorts(pseudoFlowNode);
  const portSignature = ports.map((p) => `${p.handle}:${p.label}`).join('|');

  useEffect(() => {
    updateNodeInternals(id);
  }, [id, portSignature, updateNodeInternals]);

  const snippet = getNodeSummarySnippet(pseudoFlowNode);
  const unconnectedSet = new Set(data.unconnectedHandles || []);

  return (
    <div
      className={`drendor-rf-card ${selected ? 'selected' : ''} ${
        data.aiEntering ? 'ai-node-entering' : ''
      }`}
    >
      {/* Left Target Handle (on all nodes except start) */}
      {data.flowType !== 'start' && (
        <Handle
          type="target"
          position={Position.Left}
          id="in"
          className="drendor-handle"
          style={{
            left: -9,
            top: 25,
            background: '#64748B',
          }}
        />
      )}

      {/* Minimalist Monochrome Card Header */}
      <div
        style={{
          minHeight: 50,
          padding: '9px 12px',
          borderRadius: '18px 18px 0 0',
          background: selected ? 'var(--crimson-soft)' : 'var(--bg-muted)',
          borderBottom: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          transition: 'background-color 0.18s ease',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, overflow: 'hidden', minWidth: 0 }}>
          <span
            className={`apple-icon-squircle ${selected ? 'active' : ''}`}
            style={{ width: 32, height: 32, borderRadius: 9 }}
          >
            <KubaiIcon name={getModuleIconName(data.flowType)} size={17} />
          </span>
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 1 }}>
            <span
              style={{
                fontSize: 10,
                fontWeight: 750,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: selected ? 'var(--crimson-600)' : 'var(--ink-muted)',
                lineHeight: 1.15,
                whiteSpace: 'nowrap',
              }}
            >
              {meta.badge}
            </span>
            <strong
              style={{
                fontSize: 13,
                fontWeight: 750,
                lineHeight: 1.2,
                color: 'var(--ink)',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {data.nodeData.label || meta.title}
            </strong>
          </div>
        </div>

        {data.flowType !== 'start' && (
          <div className="nodrag" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <button
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                data.onDuplicateNode?.(id);
              }}
              title="Дублировать кубик"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--ink-muted)',
                cursor: 'pointer',
                padding: 4,
                display: 'flex',
              }}
            >
              <Copy size={13} />
            </button>
            <button
              type="button"
              onClick={(ev) => {
                ev.stopPropagation();
                data.onDeleteNode?.(id);
              }}
              title="Удалить кубик"
              style={{
                border: 'none',
                background: 'transparent',
                color: 'var(--ink-muted)',
                cursor: 'pointer',
                padding: 4,
                display: 'flex',
              }}
            >
              <Trash2 size={13.5} />
            </button>
          </div>
        )}
      </div>

      {/* Variable-height Summary Body */}
      <div
        style={{
          padding: '10px 14px 6px',
          fontSize: 12.5,
          color: 'var(--ink-secondary)',
          lineHeight: 1.45,
          display: '-webkit-box',
          WebkitLineClamp: 3,
          WebkitBoxOrient: 'vertical',
          overflow: 'hidden',
          wordBreak: 'break-word',
        }}
      >
        {snippet}
      </div>

      {/* Payment Gateway Kubai Badges on Payment Blocks */}
      {data.flowType === 'payment' && (
        <div
          style={{
            padding: '2px 14px 6px',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          {(
            (data.nodeData.pay_providers && data.nodeData.pay_providers.length > 0
              ? data.nodeData.pay_providers
              : (['stars', 'cryptobot', 'xrocket'] as PaymentProviderId[])) as PaymentProviderId[]
          ).map((prov) => (
            <span
              key={prov}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '2px 7px',
                borderRadius: 999,
                background: 'var(--bg-muted)',
                border: '1px solid var(--border)',
                fontSize: 10.5,
                fontWeight: 700,
                color: 'var(--ink-secondary)',
              }}
            >
              <KubaiIcon name={getPaymentIconName(prov)} size={13} />
              <span>
                {prov === 'stars'
                  ? 'Stars'
                  : prov === 'cryptobot'
                  ? 'CryptoBot'
                  : prov === 'xrocket'
                  ? 'xRocket'
                  : 'СБП'}
              </span>
            </span>
          ))}
        </div>
      )}

      {/* Output Port Rows — each row houses its own exact right-hand <Handle />! */}
      <div
        style={{
          padding: '6px 12px 12px',
          display: 'flex',
          flexDirection: 'column',
          gap: 6,
        }}
      >
        {ports.map((port) => {
          const isWarn = Boolean(data.highlightUnconnected && unconnectedSet.has(port.handle));
          return (
            <div
              key={port.handle}
              style={{
                position: 'relative',
                minHeight: 33,
                padding: '5px 12px',
                borderRadius: 10,
                background: isWarn ? 'rgba(245, 158, 11, 0.14)' : 'var(--bg-muted)',
                border: isWarn
                  ? '1px solid rgba(245, 158, 11, 0.65)'
                  : '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                fontSize: 12,
                fontWeight: 650,
              }}
            >
              <span
                style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {port.label}
              </span>

              <Handle
                type="source"
                position={Position.Right}
                id={port.handle}
                className={`drendor-handle ${isWarn ? 'drendor-handle-warn' : ''}`}
                style={{
                  right: -19,
                  top: '50%',
                  background: port.color,
                }}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
};
