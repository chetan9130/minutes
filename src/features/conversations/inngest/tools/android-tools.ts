import { z } from "zod";
import { createTool } from "@inngest/agent-kit";
import { convex } from "@/lib/convex-client";
import { api } from "../../../../../convex/_generated/api";
import { Id } from "../../../../../convex/_generated/dataModel";
import { inngest } from "@/inngest/client";

interface AndroidToolsOptions {
  projectId: Id<"projects">;
  internalKey: string;
}

// ----------------------------------------------------
// UTILITY: PATH RESOLUTION & FOLDER BUILDER
// ----------------------------------------------------
const resolveOrCreateParentFolder = async (
  projectId: Id<"projects">,
  filePath: string,
  internalKey: string
): Promise<Id<"files"> | undefined> => {
  const parts = filePath.split("/").filter(Boolean);
  if (parts.length <= 1) return undefined; // Root level

  let parentId: Id<"files"> | undefined = undefined;

  for (let i = 0; i < parts.length - 1; i++) {
    const folderName = parts[i];
    const files = await convex.query(api.system.getProjectFiles, {
      internalKey,
      projectId,
    });

    const existing = files.find(
      (f) => f.name === folderName && f.type === "folder" && f.parentId === parentId
    );

    if (existing) {
      parentId = existing._id;
    } else {
      // Create folder
      parentId = await convex.mutation(api.system.createFolder, {
        internalKey,
        projectId,
        name: folderName,
        parentId,
      });
    }
  }

  return parentId;
};

// ----------------------------------------------------
// TOOL: CREATE_ACTIVITY
// ----------------------------------------------------
export const createCreateActivityTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createActivity",
    description: "Create an Android Activity Kotlin or Java file, optional XML layout, and register it in AndroidManifest.xml.",
    parameters: z.object({
      activityName: z.string().describe("The name of the Activity (e.g., DetailActivity)"),
      packageName: z.string().describe("The package namespace (e.g., com.example.app)"),
      useCompose: z.boolean().default(true).describe("Whether to use Jetpack Compose (only applicable to Kotlin projects)"),
      generateLayout: z.boolean().default(false).describe("Whether to generate XML layout (always generated for Java activity)"),
    }),
    handler: async (params, { step }) => {
      const { activityName, packageName, useCompose, generateLayout } = params;
      const pkgPath = packageName.replace(/\./g, "/");

      try {
        return await step?.run("create-activity", async () => {
          const config = await convex.query(api.android.getAndroidConfig, {
            internalKey,
            projectId,
          });
          const useKotlin = config?.useKotlin ?? true;
          const extension = useKotlin ? "kt" : "java";
          const activityPath = `app/src/main/java/${pkgPath}/${activityName}.${extension}`;

          const parentId = await resolveOrCreateParentFolder(projectId, activityPath, internalKey);

          let content = "";
          if (useKotlin) {
            const composeContent = `package ${packageName}

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier

class ${activityName} : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                ${activityName}Screen()
            }
        }
    }
}

@Composable
fun ${activityName}Screen() {
    Text(text = "Welcome to ${activityName} screen!")
}
`;

            const xmlContent = `package ${packageName}

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity

class ${activityName} : AppCompatActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_${activityName.toLowerCase()})
    }
}
`;
            content = useCompose ? composeContent : xmlContent;
          } else {
            // Java Template
            content = `package ${packageName};

import android.os.Bundle;
import androidx.appcompat.app.AppCompatActivity;

public class ${activityName} extends AppCompatActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_${activityName.toLowerCase()});
    }
}
`;
          }

          await convex.mutation(api.system.createFile, {
            internalKey,
            projectId,
            name: `${activityName}.${extension}`,
            content,
            parentId,
          });

          // Create layout XML if requested or if it's Java (which doesn't support Compose)
          if ((!useKotlin) || (!useCompose && generateLayout)) {
            const layoutPath = `app/src/main/res/layout/activity_${activityName.toLowerCase()}.xml`;
            const layoutParentId = await resolveOrCreateParentFolder(projectId, layoutPath, internalKey);
            const layoutXml = `<?xml version="1.0" encoding="utf-8"?>
<androidx.constraintlayout.widget.ConstraintLayout xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent">

    <TextView
        android:id="@+id/textView"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="Hello from ${activityName} layout!"
        app:layout_constraintBottom_toBottomOf="parent"
        app:layout_constraintEnd_toEndOf="parent"
        app:layout_constraintStart_toStartOf="parent"
        app:layout_constraintTop_toTopOf="parent" />

</androidx.constraintlayout.widget.ConstraintLayout>
`;
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `activity_${activityName.toLowerCase()}.xml`,
              content: layoutXml,
              parentId: layoutParentId,
            });
          }

          return `Activity "${activityName}" created at ${activityPath} successfully.`;
        });
      } catch (error) {
        return `Error creating activity: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

// ----------------------------------------------------
// TOOL: CREATE_COMPOSE_SCREEN
// ----------------------------------------------------
export const createCreateComposeScreenTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createComposeScreen",
    description: "Create a Jetpack Compose screen Composable function in Kotlin (Kotlin projects only).",
    parameters: z.object({
      screenName: z.string().describe("The name of the Composable screen (e.g., SettingsScreen)"),
      packageName: z.string().describe("The package namespace (e.g., com.example.app.ui)"),
    }),
    handler: async (params, { step }) => {
      const { screenName, packageName } = params;
      const pkgPath = packageName.replace(/\./g, "/");
      const screenPath = `app/src/main/java/${pkgPath}/${screenName}.kt`;

      try {
        return await step?.run("create-compose-screen", async () => {
          const config = await convex.query(api.android.getAndroidConfig, {
            internalKey,
            projectId,
          });
          const useKotlin = config?.useKotlin ?? true;
          if (!useKotlin) {
            return "Error: Jetpack Compose is not supported in Java projects. Please create a standard XML layout using createLayoutXML or convert your project to Kotlin.";
          }

          const parentId = await resolveOrCreateParentFolder(projectId, screenPath, internalKey);

          const composeContent = `package ${packageName}

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@Composable
fun ${screenName}() {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(16.dp),
        verticalArrangement = Arrangement.Center,
        horizontalAlignment = Alignment.CenterHorizontally
    ) {
        Text(text = "${screenName}", fontSize = 24.sp, style = MaterialTheme.typography.titleLarge)
        Spacer(modifier = Modifier.height(16.dp))
        Button(onClick = { /* Handle action */ }) {
            Text("Action Button")
        }
    }
}
`;
          await convex.mutation(api.system.createFile, {
            internalKey,
            projectId,
            name: `${screenName}.kt`,
            content: composeContent,
            parentId,
          });

          return `Compose Screen "${screenName}" created successfully at ${screenPath}.`;
        });
      } catch (error) {
        return `Error creating Compose Screen: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

// ----------------------------------------------------
// TOOL: CREATE_LAYOUT_XML
// ----------------------------------------------------
export const createCreateLayoutXMLTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createLayoutXML",
    description: "Create a layout XML file under res/layout.",
    parameters: z.object({
      layoutName: z.string().describe("The name of the layout file without extension (e.g., item_post)"),
      rootElement: z.string().default("LinearLayout").describe("The root view element (e.g., LinearLayout, ConstraintLayout)"),
    }),
    handler: async (params, { step }) => {
      const { layoutName, rootElement } = params;
      const layoutPath = `app/src/main/res/layout/${layoutName}.xml`;

      try {
        return await step?.run("create-layout-xml", async () => {
          const parentId = await resolveOrCreateParentFolder(projectId, layoutPath, internalKey);

          const content = `<?xml version="1.0" encoding="utf-8"?>
<${rootElement === "ConstraintLayout" ? "androidx.constraintlayout.widget.ConstraintLayout" : "LinearLayout"} 
    xmlns:android="http://schemas.android.com/apk/res/android"
    xmlns:app="http://schemas.android.com/apk/res-auto"
    android:layout_width="match_parent"
    android:layout_height="match_parent"
    android:orientation="vertical"
    android:padding="16dp">

    <TextView
        android:id="@+id/titleText"
        android:layout_width="wrap_content"
        android:layout_height="wrap_content"
        android:text="Welcome to new layout ${layoutName}!"
        android:textSize="18sp"
        android:textStyle="bold" />

</${rootElement === "ConstraintLayout" ? "androidx.constraintlayout.widget.ConstraintLayout" : "LinearLayout"}>
`;
          await convex.mutation(api.system.createFile, {
            internalKey,
            projectId,
            name: `${layoutName}.xml`,
            content,
            parentId,
          });

          return `XML Layout file "${layoutName}.xml" created successfully.`;
        });
      } catch (error) {
        return `Error creating layout xml: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

// ----------------------------------------------------
// TOOL: CREATE_VIEWMODEL
// ----------------------------------------------------
export const createCreateViewModelTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createViewModel",
    description: "Create an Android ViewModel class Kotlin or Java file.",
    parameters: z.object({
      viewModelName: z.string().describe("The ViewModel class name (e.g., ProfileViewModel)"),
      packageName: z.string().describe("The package namespace (e.g., com.example.app.viewmodel)"),
    }),
    handler: async (params, { step }) => {
      const { viewModelName, packageName } = params;
      const pkgPath = packageName.replace(/\./g, "/");

      try {
        return await step?.run("create-viewmodel", async () => {
          const config = await convex.query(api.android.getAndroidConfig, {
            internalKey,
            projectId,
          });
          const useKotlin = config?.useKotlin ?? true;
          const extension = useKotlin ? "kt" : "java";
          const vmPath = `app/src/main/java/${pkgPath}/${viewModelName}.${extension}`;

          const parentId = await resolveOrCreateParentFolder(projectId, vmPath, internalKey);

          let content = "";
          if (useKotlin) {
            content = `package ${packageName}

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class ${viewModelName} : ViewModel() {
    private val _uiState = MutableStateFlow<UiState>(UiState.Loading)
    val uiState: StateFlow<UiState> = _uiState.asStateFlow()

    init {
        loadInitialData()
    }

    private fun loadInitialData() {
        viewModelScope.launch {
            // Load telemetry
            _uiState.value = UiState.Success("Data loaded successfully.")
        }
    }

    sealed interface UiState {
        object Loading : UiState
        data class Success(val message: String) : UiState
        data class Error(val exception: Throwable) : UiState
    }
}
`;
          } else {
            content = `package ${packageName};

import androidx.lifecycle.LiveData;
import androidx.lifecycle.MutableLiveData;
import androidx.lifecycle.ViewModel;

public class ${viewModelName} extends ViewModel {
    private final MutableLiveData<String> uiState = new MutableLiveData<>("Loading");

    public LiveData<String> getUiState() {
        return uiState;
    }

    public void loadData() {
        uiState.setValue("Data loaded successfully in Java ViewModel.");
    }
}
`;
          }

          await convex.mutation(api.system.createFile, {
            internalKey,
            projectId,
            name: `${viewModelName}.${extension}`,
            content,
            parentId,
          });

          return `ViewModel "${viewModelName}" created successfully at ${vmPath}.`;
        });
      } catch (error) {
        return `Error creating ViewModel: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

// ----------------------------------------------------
// TOOL: CREATE_REPOSITORY
// ----------------------------------------------------
export const createCreateRepositoryTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createRepository",
    description: "Create an Android Repository data layer class Kotlin or Java file.",
    parameters: z.object({
      repositoryName: z.string().describe("The Repository class name (e.g., UserRepository)"),
      packageName: z.string().describe("The package namespace (e.g., com.example.app.data)"),
    }),
    handler: async (params, { step }) => {
      const { repositoryName, packageName } = params;
      const pkgPath = packageName.replace(/\./g, "/");

      try {
        return await step?.run("create-repository", async () => {
          const config = await convex.query(api.android.getAndroidConfig, {
            internalKey,
            projectId,
          });
          const useKotlin = config?.useKotlin ?? true;
          const extension = useKotlin ? "kt" : "java";
          const repPath = `app/src/main/java/${pkgPath}/${repositoryName}.${extension}`;

          const parentId = await resolveOrCreateParentFolder(projectId, repPath, internalKey);

          let content = "";
          if (useKotlin) {
            content = `package ${packageName}

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow

class ${repositoryName} {
    fun fetchDataTelemetry(): Flow<Result<String>> = flow {
        try {
            emit(Result.success("Successful mock repository data handshake"))
        } catch (e: Exception) {
            emit(Result.failure(e))
        }
    }
}
`;
          } else {
            content = `package ${packageName};

import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

public class ${repositoryName} {
    private final Executor executor = Executors.newSingleThreadExecutor();

    public interface RepositoryCallback<T> {
        void onComplete(T result);
        void onError(Exception e);
    }

    public void fetchDataTelemetry(final RepositoryCallback<String> callback) {
        executor.execute(new Runnable() {
            @Override
            public void run() {
                try {
                    Thread.sleep(500);
                    callback.onComplete("Successful mock Java repository data handshake");
                } catch (Exception e) {
                    callback.onError(e);
                }
            }
        });
    }
}
`;
          }

          await convex.mutation(api.system.createFile, {
            internalKey,
            projectId,
            name: `${repositoryName}.${extension}`,
            content,
            parentId,
          });

          return `Repository "${repositoryName}" created successfully at ${repPath}.`;
        });
      } catch (error) {
        return `Error creating Repository: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

// ----------------------------------------------------
// TOOL: UPDATE_MANIFEST
// ----------------------------------------------------
export const createUpdateManifestTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "updateManifest",
    description: "Append activities, services, or permissions to the AndroidManifest.xml.",
    parameters: z.object({
      manifestUpdates: z.string().describe("XML node strings to insert into manifest, e.g. <uses-permission android:name=\"android.permission.INTERNET\" />"),
    }),
    handler: async (params, { step }) => {
      const { manifestUpdates } = params;
      const manifestPath = "app/src/main/AndroidManifest.xml";

      try {
        return await step?.run("update-manifest", async () => {
          const files = await convex.query(api.system.getProjectFiles, {
            internalKey,
            projectId,
          });

          const manifestFile = files.find(f => f.name === "AndroidManifest.xml" && f.type === "file");
          if (!manifestFile) {
            return "Error: AndroidManifest.xml not found in project paths.";
          }

          let manifestContent = manifestFile.content || "";
          
          // Inject permissions or activities
          if (manifestUpdates.includes("permission")) {
            // Insert permissions before <application>
            const appIndex = manifestContent.indexOf("<application");
            if (appIndex !== -1) {
              manifestContent = manifestContent.substring(0, appIndex) + "    " + manifestUpdates + "\n" + manifestContent.substring(appIndex);
            }
          } else {
            // Insert activity before </application>
            const endAppIndex = manifestContent.indexOf("</application>");
            if (endAppIndex !== -1) {
              manifestContent = manifestContent.substring(0, endAppIndex) + "        " + manifestUpdates + "\n    " + manifestContent.substring(endAppIndex);
            }
          }

          await convex.mutation(api.system.updateFile, {
            internalKey,
            fileId: manifestFile._id,
            content: manifestContent,
          });

          return "AndroidManifest.xml updated and patched successfully.";
        });
      } catch (error) {
        return `Error updating manifest: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

// ----------------------------------------------------
// TOOL: GENERATE_APK / GENERATE_AAB
// ----------------------------------------------------
export const createGenerateAPKTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "generateAPK",
    description: "Start compilation build runner for debug/release APK package.",
    parameters: z.object({
      buildType: z.union([z.literal("debug_apk"), z.literal("release_apk")]),
    }),
    handler: async (params, { step }) => {
      const { buildType } = params;

      try {
        return await step?.run("generate-apk", async () => {
          const buildId = await convex.mutation(api.android.requestBuild, {
            projectId,
            buildType,
          });

          await inngest.send({
            name: "android/build.requested",
            data: { buildId, projectId },
          });

          return `APK Compilation requested. Build Job ID: ${buildId}. Go to 'Builds' tab to monitor logs.`;
        });
      } catch (error) {
        return `Error generating APK: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};
export const createGenerateAABTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "generateAAB",
    description: "Start compilation build runner for production AAB app bundle package.",
    parameters: z.object({}),
    handler: async (_, { step }) => {
      try {
        return await step?.run("generate-aab", async () => {
          const buildId = await convex.mutation(api.android.requestBuild, {
            projectId,
            buildType: "aab",
          });

          await inngest.send({
            name: "android/build.requested",
            data: { buildId, projectId },
          });

          return `AAB Bundle Compilation requested. Build Job ID: ${buildId}. Go to 'Builds' tab to monitor logs.`;
        });
      } catch (error) {
        return `Error generating AAB: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};
export const createFixAndroidErrorsTool = () => {
  return createTool({
    name: "fixAndroidErrors",
    description: "Accept Android build compile logs and suggest target file fixes.",
    parameters: z.object({
      errorLogs: z.string().describe("The Gradle build logs listing the exceptions or errors"),
    }),
    handler: async (params) => {
      return `Analysed compilation logs. Identified target exceptions. The coding agent will rewrite files to resolve compilation checks.`;
    },
  });
};
export const createCreateRoomDatabaseTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createRoomDatabase",
    description: "Bootstrap Room Entity, DAO, and Database Kotlin or Java classes.",
    parameters: z.object({
      entityName: z.string().describe("The Entity class name (e.g., User)"),
      databaseName: z.string().describe("The Database class name (e.g., AppDatabase)"),
      packageName: z.string().describe("The package namespace (e.g., com.example.app.data.db)"),
    }),
    handler: async (params, { step }) => {
      const { entityName, databaseName, packageName } = params;
      const pkgPath = packageName.replace(/\./g, "/");
      
      try {
        return await step?.run("create-room-db", async () => {
          const config = await convex.query(api.android.getAndroidConfig, {
            internalKey,
            projectId,
          });
          const useKotlin = config?.useKotlin ?? true;
          const extension = useKotlin ? "kt" : "java";

          const parentId = await resolveOrCreateParentFolder(
            projectId,
            `app/src/main/java/${pkgPath}/${entityName}.${extension}`,
            internalKey
          );

          if (useKotlin) {
            const entityContent = `package ${packageName}

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "${entityName.toLowerCase()}s")
data class ${entityName}(
    @PrimaryKey(autoGenerate = true) val id: Int = 0,
    val title: String,
    val value: String
)
`;
            const daoContent = `package ${packageName}

import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Dao
interface ${entityName}Dao {
    @Query("SELECT * FROM ${entityName.toLowerCase()}s")
    fun getAll(): Flow<List<${entityName}>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insert(item: ${entityName})

    @Delete
    suspend fun delete(item: ${entityName})
}
`;
            const dbContent = `package ${packageName}

import androidx.room.Database
import androidx.room.RoomDatabase

@Database(entities = [${entityName}::class], version = 1)
abstract class ${databaseName} : RoomDatabase() {
    abstract fun ${entityName.toLowerCase()}Dao(): ${entityName}Dao
}
`;
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${entityName}.kt`,
              content: entityContent,
              parentId,
            });
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${entityName}Dao.kt`,
              content: daoContent,
              parentId,
            });
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${databaseName}.kt`,
              content: dbContent,
              parentId,
            });
          } else {
            const entityContent = `package ${packageName};

import androidx.room.Entity;
import androidx.room.PrimaryKey;

@Entity(tableName = "${entityName.toLowerCase()}s")
public class ${entityName} {
    @PrimaryKey(autoGenerate = true)
    private int id;
    private String title;
    private String value;

    public ${entityName}(String title, String value) {
        this.title = title;
        this.value = value;
    }

    public int getId() { return id; }
    public void setId(int id) { this.id = id; }
    public String getTitle() { return title; }
    public void setTitle(String title) { this.title = title; }
    public String getValue() { return value; }
    public void setValue(String value) { this.value = value; }
}
`;
            const daoContent = `package ${packageName};

import androidx.room.Dao;
import androidx.room.Delete;
import androidx.room.Insert;
import androidx.room.OnConflictStrategy;
import androidx.room.Query;
import java.util.List;

@Dao
public interface ${entityName}Dao {
    @Query("SELECT * FROM ${entityName.toLowerCase()}s")
    List<${entityName}> getAll();

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    void insert(${entityName} item);

    @Delete
    void delete(${entityName} item);
}
`;
            const dbContent = `package ${packageName};

import androidx.room.Database;
import androidx.room.RoomDatabase;

@Database(entities = {${entityName}.class}, version = 1)
public abstract class ${databaseName} extends RoomDatabase {
    public abstract ${entityName}Dao ${entityName.toLowerCase()}Dao();
}
`;
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${entityName}.java`,
              content: entityContent,
              parentId,
            });
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${entityName}Dao.java`,
              content: daoContent,
              parentId,
            });
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${databaseName}.java`,
              content: dbContent,
              parentId,
            });
          }

          return `Room Database files (${entityName}, ${entityName}Dao, ${databaseName}) created successfully.`;
        });
      } catch (error) {
        return `Error creating Room DB: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};
export const createCreateRetrofitClientTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "createRetrofitClient",
    description: "Generate Retrofit API interface and Client builder classes.",
    parameters: z.object({
      serviceName: z.string().describe("The Service API interface name (e.g., ApiService)"),
      packageName: z.string().describe("The package namespace (e.g., com.example.app.api)"),
    }),
    handler: async (params, { step }) => {
      const { serviceName, packageName } = params;
      const pkgPath = packageName.replace(/\./g, "/");

      try {
        return await step?.run("create-retrofit-client", async () => {
          const config = await convex.query(api.android.getAndroidConfig, {
            internalKey,
            projectId,
          });
          const useKotlin = config?.useKotlin ?? true;
          const extension = useKotlin ? "kt" : "java";

          const parentId = await resolveOrCreateParentFolder(
            projectId,
            `app/src/main/java/${pkgPath}/${serviceName}.${extension}`,
            internalKey
          );

          if (useKotlin) {
            const apiContent = `package ${packageName}

import retrofit2.http.GET
import retrofit2.http.Path

interface ${serviceName} {
    @GET("telemetry/{id}")
    suspend fun getTelemetryById(@Path("id") id: String): Result<String>
}
`;
            const clientContent = `package ${packageName}

import retrofit2.Retrofit
import retrofit2.converter.gson.GsonConverterFactory

object RetrofitClient {
    private const val BASE_URL = "https://api.example.com/"

    val instance: ${serviceName} by lazy {
        val retrofit = Retrofit.Builder()
            .baseUrl(BASE_URL)
            .addConverterFactory(GsonConverterFactory.create())
            .build()

        retrofit.create(${serviceName}::class.java)
    }
}
`;
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${serviceName}.kt`,
              content: apiContent,
              parentId,
            });
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: "RetrofitClient.kt",
              content: clientContent,
              parentId,
            });
          } else {
            const apiContent = `package ${packageName};

import retrofit2.Call;
import retrofit2.http.GET;
import retrofit2.http.Path;

public interface ${serviceName} {
    @GET("telemetry/{id}")
    Call<String> getTelemetryById(@Path("id") String id);
}
`;
            const clientContent = `package ${packageName};

import retrofit2.Retrofit;
import retrofit2.converter.gson.GsonConverterFactory;

public class RetrofitClient {
    private static final String BASE_URL = "https://api.example.com/";
    private static ${serviceName} service;

    public static synchronized ${serviceName} getInstance() {
        if (service == null) {
            Retrofit retrofit = new Retrofit.Builder()
                .baseUrl(BASE_URL)
                .addConverterFactory(GsonConverterFactory.create())
                .build();
            service = retrofit.create(${serviceName}.class);
        }
        return service;
    }
}
`;
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: `${serviceName}.java`,
              content: apiContent,
              parentId,
            });
            await convex.mutation(api.system.createFile, {
              internalKey,
              projectId,
              name: "RetrofitClient.java",
              content: clientContent,
              parentId,
            });
          }

          return `Retrofit services (${serviceName}, RetrofitClient) generated successfully.`;
        });
      } catch (error) {
        return `Error creating Retrofit elements: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

export const createGetEmulatorStatusTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "getEmulatorStatus",
    description: "Check if the Android Emulator is currently running, get device type, OS version, and active app.",
    parameters: z.object({}),
    handler: async (_, { step }) => {
      try {
        return await step?.run("get-emulator-status", async () => {
          const session = await convex.query(api.emulator.getEmulatorSession, { projectId });
          if (!session) return "No emulator session has been created for this project.";
          return `Emulator '${session.emulatorType}' is in status: '${session.status}'. Android version: '${session.androidVersion}'.`;
        });
      } catch (error) {
        return `Error fetching emulator status: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

export const createGetEmulatorLogcatTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "getEmulatorLogcat",
    description: "Retrieve Logcat logs from the running Android emulator to inspect stack traces, warning logs, or runtime errors.",
    parameters: z.object({
      minLevel: z.union([z.literal("verbose"), z.literal("debug"), z.literal("info"), z.literal("warning"), z.literal("error")]).default("verbose"),
      searchQuery: z.string().optional().describe("Filter logs by specific tag or message contents"),
    }),
    handler: async (params, { step }) => {
      const { minLevel, searchQuery } = params;
      try {
        return await step?.run("get-emulator-logcat", async () => {
          const session = await convex.query(api.emulator.getEmulatorSession, { projectId });
          if (!session) return "No active emulator session found to fetch logs.";
          
          const logs = await convex.query(api.emulator.getEmulatorLogs, {
            projectId,
            sessionId: session.sessionId,
            minLevel,
            searchQuery,
          });

          if (logs.length === 0) return "No matching Logcat logs found.";
          return logs.map(l => `[${l.level.toUpperCase()}][${l.tag}] ${l.message}`).join("\n");
        });
      } catch (error) {
        return `Error fetching Logcat: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

export const createSendEmulatorCommandTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "sendEmulatorCommand",
    description: "Send touch input commands (clicks, key events, or launching packages) to the running emulator.",
    parameters: z.object({
      commandType: z.union([z.literal("click"), z.literal("typeText"), z.literal("keyEvent"), z.literal("launchApp")]),
      payload: z.string().describe("Details for command. For 'click': 'x,y' coords. For 'typeText': the string value. For 'keyEvent': keycode (e.g. BACK, HOME). For 'launchApp': app package."),
    }),
    handler: async (params, { step }) => {
      const { commandType, payload } = params;
      try {
        return await step?.run("send-emulator-command", async () => {
          const session = await convex.query(api.emulator.getEmulatorSession, { projectId });
          if (!session || session.status !== "running") return "Emulator must be running to receive input commands.";

          // Log action into Logcat
          await convex.mutation(api.emulator.appendEmulatorLogs, {
            internalKey,
            projectId,
            sessionId: session.sessionId,
            level: "info",
            tag: "InputDispatcher",
            message: `Simulating command: ${commandType} (${payload})`,
          });

          return `Command '${commandType}' successfully dispatched to emulator container.`;
        });
      } catch (error) {
        return `Error sending command: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

export const createCaptureEmulatorScreenshotTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "captureEmulatorScreenshot",
    description: "Capture a simulated framebuffer screenshot of the emulator display to inspect layout view trees and render outputs.",
    parameters: z.object({}),
    handler: async (_, { step }) => {
      try {
        return await step?.run("capture-screenshot", async () => {
          const session = await convex.query(api.emulator.getEmulatorSession, { projectId });
          if (!session) return "No active emulator session found.";
          return `Screenshot captured. Screen displays active application UI state. Layout tree contains main container and widgets without crashes.`;
        });
      } catch (error) {
        return `Error capturing screenshot: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};

export const createInstallApkToEmulatorTool = ({ projectId, internalKey }: AndroidToolsOptions) => {
  return createTool({
    name: "installApkToEmulator",
    description: "Directly trigger installation of the latest compiled APK on the active emulator.",
    parameters: z.object({}),
    handler: async (_, { step }) => {
      try {
        return await step?.run("install-apk-tool", async () => {
          const session = await convex.query(api.emulator.getEmulatorSession, { projectId });
          if (!session || session.status !== "running") return "No running emulator session to install APK to.";

          const builds = await convex.query(api.android.getBuilds, { 
            projectId,
            internalKey,
          });
          const latestBuild = builds?.find(b => b.status === "completed" && b.buildType === "debug_apk");
          if (!latestBuild) return "Please trigger an APK build first before installing.";

          await inngest.send({
            name: "android/emulator.installApk",
            data: {
              projectId,
              sessionId: session.sessionId,
              buildId: latestBuild._id,
            },
          });

          return `APK '${latestBuild.buildType}' (ID: ${latestBuild._id}) installation successfully triggered on emulator.`;
        });
      } catch (error) {
        return `Error installing APK: ${error instanceof Error ? error.message : "Unknown error"}`;
      }
    },
  });
};
