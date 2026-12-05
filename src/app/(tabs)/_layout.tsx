import { THEME } from "@/lib/theme";
import { Tabs } from "expo-router";
import { Download, Library, Tv } from "lucide-react-native";

export default function TabLayout() {
	return (
		<Tabs
			screenOptions={{
				headerShown: false,
				tabBarActiveTintColor: THEME.accent,
				tabBarInactiveTintColor: THEME.secondary,
				tabBarStyle: {
					backgroundColor: THEME.background,
					borderTopColor: THEME.border,
					borderTopWidth: 1,
					paddingTop: 8,
				},
				sceneStyle: {
					backgroundColor: THEME.background,
				},
			}}
		>
			<Tabs.Screen
				name="index"
				options={{
					title: "Rooms",
					tabBarIcon: ({ color, size, focused }) => (
						<Tv
							size={size}
							color={color}
							strokeWidth={focused ? 2.2 : 1.8}
						/>
					),
				}}
			/>
			<Tabs.Screen
				name="library"
				options={{
					title: "Library",
					tabBarIcon: ({ color, size, focused }) => (
						<Library
							size={size}
							color={color}
							strokeWidth={focused ? 2.2 : 1.8}
						/>
					),
				}}
			/>
			<Tabs.Screen
				name="downloads"
				options={{
					title: "Downloads",
					tabBarIcon: ({ color, size, focused }) => (
						<Download
							size={size}
							color={color}
							strokeWidth={focused ? 2.2 : 1.8}
						/>
					),
				}}
			/>
		</Tabs>
	);
}
