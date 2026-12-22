import React from 'react';
import { FlowNodeType, PaymentProviderId } from '../api/types';

export type KubaiModuleIconName =
  | 'mod-start'
  | 'mod-message'
  | 'mod-input'
  | 'mod-condition'
  | 'mod-delay'
  | 'mod-payment'
  | 'mod-delivery'
  | 'mod-db_action'
  | 'mod-tag_crm'
  | 'mod-random'
  | 'mod-channel_post'
  | 'mod-webhook'
  | 'mod-ai'
  | 'mod-anon_hub';

export type KubaiUiIconName =
  | 'ui-modules'
  | 'ui-copilot'
  | 'ui-inspector'
  | 'ui-test'
  | 'ui-users'
  | 'ui-emoji'
  | 'ui-triggers'
  | 'ui-broadcast'
  | 'ui-channel'
  | 'ui-database'
  | 'ui-crown'
  | 'ui-shield'
  | 'ui-miniapp';

export type KubaiPaymentIconName =
  | 'pay-stars'
  | 'pay-cryptobot'
  | 'pay-xrocket'
  | 'pay-sbp';

export type KubaiIconName =
  | KubaiModuleIconName
  | KubaiUiIconName
  | KubaiPaymentIconName;

export function getModuleIconName(type: FlowNodeType): KubaiModuleIconName {
  return `mod-${type}` as KubaiModuleIconName;
}

export function getPaymentIconName(provider: PaymentProviderId): KubaiPaymentIconName {
  return `pay-${provider}` as KubaiPaymentIconName;
}

export interface KubaiIconProps {
  name: KubaiIconName;
  size?: number;
  color?: string;
  className?: string;
  style?: React.CSSProperties;
}

export const KubaiIcon: React.FC<KubaiIconProps> = ({
  name,
  size = 20,
  color = 'currentColor',
  className = '',
  style,
}) => (
  <span
    aria-hidden="true"
    className={className ? `apple-mono-icon ${className}` : 'apple-mono-icon'}
    style={{
      display: 'inline-block',
      width: size,
      height: size,
      flexShrink: 0,
      backgroundColor: color,
      WebkitMaskImage: `url(/icons/${name}.svg)`,
      maskImage: `url(/icons/${name}.svg)`,
      WebkitMaskRepeat: 'no-repeat',
      maskRepeat: 'no-repeat',
      WebkitMaskPosition: 'center',
      maskPosition: 'center',
      WebkitMaskSize: 'contain',
      maskSize: 'contain',
      ...style,
    }}
  />
);
