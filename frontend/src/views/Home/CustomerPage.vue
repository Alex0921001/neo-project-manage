<template>
  <!-- 客户管理占位页：功能待定，先给结构占位 -->
  <div class="customer-page">
    <div class="customer-empty">
      <div class="empty-icon">
        <svg width="46" height="46" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round">
          <circle cx="9" cy="8" r="3.4"/>
          <path d="M2.5 20c0-3.3 2.9-6 6.5-6s6.5 2.7 6.5 6"/>
          <path d="M16.5 9.5h5M19 7v5"/>
        </svg>
      </div>
      <div class="empty-title">客户管理建设中</div>
      <div class="empty-desc">该模块的功能定义尚未确定，后续会在这里补充客户信息维护、关联项目与跟进记录等内容。</div>
    </div>
  </div>
</template>

<script setup>
// 客户管理：暂无业务逻辑，仅做占位
</script>

<style scoped>
.customer-page {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 40px 28px;
  overflow-y: auto;
}
.customer-empty {
  max-width: 420px;
  text-align: center;
  color: var(--text-tertiary);
}
.empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 76px;
  height: 76px;
  margin-bottom: 14px;
  border-radius: 50%;
  background: var(--bg-hover);
  color: var(--text-tertiary);
}
.empty-title {
  font-size: 14px;
  font-weight: 700;
  color: var(--text-secondary);
  margin-bottom: 8px;
}
.empty-desc {
  font-size: 12.5px;
  line-height: 1.75;
}
</style>
