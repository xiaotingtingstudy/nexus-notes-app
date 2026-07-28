import { useState, useRef, useCallback, useEffect, useMemo } from 'react';

/**
 * VirtualList - 轻量级虚拟滚动组件
 *
 * 仅渲染视口内可见项 + overscan 缓冲区，支持固定高度和弹性高度两种模式。
 *
 * @param {Object}   props
 * @param {Array}    props.items          - 数据列表
 * @param {number}   [props.itemHeight=80] - 每项固定高度 (px)
 * @param {number}   [props.containerHeight] - 容器固定高度 (px)；不传则使用 ResizeObserver 自动适配
 * @param {Function} props.renderItem     - (item, index) => ReactNode
 * @param {number}   [props.overscan=5]   - 视口外上下额外渲染项数
 * @param {string}   [props.className]    - 容器额外类名
 * @param {Object}   [props.style]        - 容器额外内联样式
 */
function VirtualList({
  items = [],
  itemHeight = 80,
  containerHeight: containerHeightProp,
  renderItem,
  overscan = 5,
  className,
  style,
}) {
  // 容器实际高度：优先使用 prop，否则通过 ResizeObserver 获取
  const [measuredHeight, setMeasuredHeight] = useState(null);
  const containerRef = useRef(null);

  // 当前滚动偏移
  const [scrollTop, setScrollTop] = useState(0);

  // ---- 计算容器高度 ----
  const containerHeight =
    typeof containerHeightProp === 'number' ? containerHeightProp : measuredHeight;

  const isFlexMode = typeof containerHeightProp !== 'number';

  // ---- ResizeObserver：弹性高度模式下监听容器尺寸变化 ----
  useEffect(() => {
    if (!isFlexMode) return;

    const el = containerRef.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const height = entry.contentRect.height;
        if (height > 0 && height !== measuredHeight) {
          setMeasuredHeight(Math.floor(height));
        }
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, [isFlexMode, measuredHeight]);

  // ---- 滚动监听 ----
  const handleScroll = useCallback((e) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  // ---- 可见范围计算 ----
  const totalCount = items.length;
  const totalHeight = totalCount * itemHeight;

  const { startIndex, endIndex, visibleItems } = useMemo(() => {
    if (containerHeight == null || containerHeight <= 0 || totalCount === 0) {
      return { startIndex: 0, endIndex: -1, visibleItems: [] };
    }

    const start = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan);
    const rawEnd = Math.ceil((scrollTop + containerHeight) / itemHeight) + overscan;
    const end = Math.min(totalCount - 1, rawEnd);

    const sliced = [];
    for (let i = start; i <= end; i++) {
      sliced.push({ item: items[i], index: i });
    }

    return { startIndex: start, endIndex: end, visibleItems: sliced };
  }, [scrollTop, containerHeight, itemHeight, overscan, items, totalCount]);

  // ---- 容器样式 ----
  const containerStyle = useMemo(() => {
    const base = {
      overflow: 'auto',
      position: 'relative',
    };
    if (typeof containerHeightProp === 'number') {
      base.height = containerHeightProp;
    }
    if (style) {
      Object.assign(base, style);
    }
    return base;
  }, [containerHeightProp, style]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={containerStyle}
      onScroll={handleScroll}
    >
      {/* 总高度占位，维持正确滚动条 */}
      <div style={{ height: totalHeight, position: 'relative' }}>
        {visibleItems.map(({ item, index }) => (
          <div
            key={index}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              right: 0,
              height: itemHeight,
              transform: `translateY(${index * itemHeight}px)`,
              overflow: 'hidden',
            }}
          >
            {renderItem(item, index)}
          </div>
        ))}
      </div>
    </div>
  );
}

export default VirtualList;
