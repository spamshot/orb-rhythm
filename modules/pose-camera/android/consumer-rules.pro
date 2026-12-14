# Release builds shrink code with R8. Both of these create classes by name, which R8 cannot see.
# Without them the app crashes on launch (Room) or the camera view fails to start (ML Kit).
-keep class * extends androidx.room.RoomDatabase { <init>(); }
-keep class * implements com.google.firebase.components.ComponentRegistrar { <init>(); }
-keep class com.google.mlkit.** { *; }
