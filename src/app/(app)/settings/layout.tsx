import { SettingsTabs } from "@/components/settings/settings-tabs";

export default function SettingsLayout({ children }: LayoutProps<"/settings">) {
  return (
    <div className="grid grid-cols-1 gap-6">
      <SettingsTabs />
      {children}
    </div>
  );
}
