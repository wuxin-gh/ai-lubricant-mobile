/**
 * 任务端口预览底部 sheet（对齐 Web task-detail 的端口预览 Dialog）。
 *
 * 网关请求日志已下线（用户口径：没必要）；这里只剩端口预览一个 sheet。
 */
import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Linking, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { ApiError } from '@/api/client';
import { listUserTaskPorts, type UserTaskPort } from '@/api/task';
import { EmptyView } from '@/components/ui';
import { Icons } from '@/components/Icons';
import { spacing, useTheme, type Theme } from '@/theme';

function SheetShell({ title, sub, onClose, children }: { title: string; sub?: string; onClose: () => void; children: React.ReactNode }) {
  const t = useTheme();
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={onClose} />
      <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, maxHeight: '82%', backgroundColor: t.bg2, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 18, ...t.shLift }}>
        <View style={{ width: 38, height: 4, borderRadius: 99, backgroundColor: t.line2, alignSelf: 'center', marginTop: 10 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ color: t.tx, fontSize: 15, fontWeight: '800' }}>{title}</Text>
            {sub ? <Text style={{ color: t.tx3, fontSize: 11, marginTop: 2 }}>{sub}</Text> : null}
          </View>
          <Pressable onPress={onClose} hitSlop={8}><Icons.x size={18} color={t.tx2} sw={2.1} /></Pressable>
        </View>
        {children}
      </View>
    </Modal>
  );
}

/** 端口预览：port 列表 + preview_url 打开（对齐 Web TaskPreviewPanel）。 */
export function TaskPortsSheet({ taskId, onClose }: { taskId: string; onClose: () => void }) {
  const t = useTheme();
  const [ports, setPorts] = useState<UserTaskPort[] | null>(null);
  const [supported, setSupported] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const result = await listUserTaskPorts(taskId);
      setPorts(result.ports || []);
      setSupported(result.supported !== false);
      setError('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '端口列表加载失败');
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => { void load(); }, [load]);

  return (
    <SheetShell
      title="端口预览"
      sub={supported ? undefined : '当前节点未提供端口能力'}
      onClose={onClose}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: spacing.pad }}>
        <Pressable onPress={() => void load()} disabled={loading} style={{ padding: 6, opacity: loading ? 0.5 : 1 }}>
          {loading ? <Icons.refresh size={16} color={t.tx3} sw={2.2} /> : <Icons.refresh size={16} color={t.tx2} sw={2} />}
        </Pressable>
      </View>
      {error ? <Text style={{ color: t.red, fontSize: 12, paddingHorizontal: spacing.pad, paddingBottom: 8 }}>{error}</Text> : null}
      {ports && ports.length > 0 ? (
        <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.pad, gap: 8, paddingBottom: 8 }}>
          {ports.map((port) => {
            const url = port.preview_url || '';
            const failed = !url;
            return (
              <View key={String(port.port)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: failed ? t.line : t.acGhost, borderRadius: 12, padding: 12, backgroundColor: t.bg3 }}>
                <Icons.globe size={16} color={failed ? t.tx3 : t.acTx} sw={2} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: t.tx, fontSize: 13.5, fontWeight: '700' }}>端口 {port.port}</Text>
                  <Text numberOfLines={2} style={{ color: failed ? t.amber : t.tx3, fontSize: 11.5, lineHeight: 16, marginTop: 2 }}>
                    {failed ? (port.error_message || '暂无访问地址') : url}
                  </Text>
                </View>
                {url ? (
                  <Pressable onPress={() => { void Linking.openURL(url); }} style={({ pressed }) => [{ height: 32, paddingHorizontal: 13, borderRadius: 10, backgroundColor: t.ac, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.85 }]}>
                    <Text style={{ color: t.acInk, fontSize: 12.5, fontWeight: '700' }}>打开</Text>
                  </Pressable>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : (
        <View style={{ paddingVertical: 26 }}>
          <EmptyView icon="globe" title={supported ? '暂无端口' : '当前节点未提供端口能力'} />
        </View>
      )}
    </SheetShell>
  );
}
