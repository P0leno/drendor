import React, { useMemo } from 'react';
import {
  Edge,
  EdgeLabelRenderer,
  EdgeProps,
  getBezierPath,
  getStraightPath,
  useEdges,
  useNodes,
} from '@xyflow/react';
import { EdgePathStyle } from '../../api/types';
import { computeSmartEdgePath, ObstacleBox } from './edgeRouter';

export interface DrendorRFEdgeData extends Record<string, unknown> {
  color?: string;
  pathStyle?: EdgePathStyle;
  animated?: boolean;
  aiDrawing?: boolean;
  label?: string;
  strokeWidth?: number;
}

export type DrendorRFEdge = Edge<DrendorRFEdgeData, 'drendorEdge'>;

export const DrendorCustomEdge: React.FC<EdgeProps<DrendorRFEdge>> = ({
  id,
  source,
  target,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
  selected,
}) => {
  const nodes = useNodes();
  const edges = useEdges();

  const color = data?.color || '#E11D48';
  const pathStyle: EdgePathStyle = data?.pathStyle || 'smoothstep';
  const strokeWidth = data?.strokeWidth || 2.5;
  const isAnimated = Boolean(data?.animated);
  const isDrawing = Boolean(data?.aiDrawing);
  const label = data?.label || '';

  const [edgePath, labelX, labelY] = useMemo(() => {
    if (pathStyle === 'bezier') {
      return getBezierPath({
        sourceX,
        sourceY,
        sourcePosition,
        targetX,
        targetY,
        targetPosition,
        curvature: 0.32,
      });
    }
    if (pathStyle === 'straight') {
      return getStraightPath({
        sourceX,
        sourceY,
        targetX,
        targetY,
      });
    }

    const obstacles: ObstacleBox[] = nodes.map((n) => ({
      id: n.id,
      x: n.position.x,
      y: n.position.y,
      width: n.measured?.width || 294,
      height: n.measured?.height || 176,
    }));

    const siblingEdges = edges.filter((e) => e.source === source);
    const laneIndex = Math.max(
      0,
      siblingEdges.findIndex((e) => e.id === id)
    );
    const laneCount = Math.max(1, siblingEdges.length);

    return computeSmartEdgePath({
      sourceX,
      sourceY,
      targetX,
      targetY,
      sourceId: source,
      targetId: target,
      obstacles,
      laneIndex,
      laneCount,
    });
  }, [
    id,
    source,
    target,
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
    pathStyle,
    nodes,
    edges,
  ]);

  const markerId = `drendor-arrow-${id.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  return (
    <>
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 12 12"
          refX="9.5"
          refY="6"
          markerWidth="6.5"
          markerHeight="6.5"
          orient="auto-start-reverse"
        >
          <path d="M 1 1.5 L 10.5 6 L 1 10.5 z" fill={color} />
        </marker>
      </defs>

      {/* Wide invisible hit target so clicking any arrow is super easy */}
      <path
        d={edgePath}
        fill="none"
        stroke="transparent"
        strokeWidth={22}
        style={{ cursor: 'pointer' }}
      />

      {/* Selection Glow Halo */}
      {selected && (
        <path
          d={edgePath}
          fill="none"
          stroke={color}
          strokeWidth={strokeWidth + 6}
          strokeOpacity={0.24}
          strokeLinecap="round"
        />
      )}

      {/* Main Crisp Colored Arrow */}
      <path
        id={id}
        d={edgePath}
        fill="none"
        stroke={color}
        strokeWidth={selected ? strokeWidth + 0.8 : strokeWidth}
        markerEnd={`url(#${markerId})`}
        pathLength={isDrawing ? 100 : undefined}
        className={
          isDrawing
            ? 'drendor-edge-drawing'
            : isAnimated
            ? 'drendor-edge-animated'
            : undefined
        }
        style={{
          cursor: 'pointer',
          transition: 'stroke 0.16s ease, stroke-width 0.16s ease',
        }}
      />

      {(label || selected) && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px,${labelY}px)`,
              pointerEvents: 'all',
              padding: '3px 9px',
              borderRadius: 999,
              background: selected ? color : 'var(--bg-elevated)',
              color: selected ? '#ffffff' : color,
              border: `1.5px solid ${color}`,
              fontSize: 11,
              fontWeight: 800,
              whiteSpace: 'nowrap',
              boxShadow: '0 4px 12px rgba(0,0,0,0.12)',
              cursor: 'pointer',
            }}
          >
            {label || 'Стиль'}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
};
