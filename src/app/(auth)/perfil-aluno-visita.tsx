
import { Feather, MaterialCommunityIcons } from "@expo/vector-icons";
import { Link, useLocalSearchParams, useRouter } from "expo-router";
import * as SecureStore from "expo-secure-store";
import React, { useEffect, useState } from "react";
import {
  Alert,
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { API_URL } from "../../config/api";
import { useAuth } from "../../context/AuthContext";

// =========================================================
// TIPOS
// =========================================================

type Day = "SEG" | "TER" | "QUA" | "QUI" | "SEX" | "SAB" | "DOM";

type Nivel = "iniciante" | "intermediario" | "avancado";

type TrainingIconName =
  React.ComponentProps<typeof MaterialCommunityIcons>["name"];

type Workout = {
  icon: TrainingIconName;
  desc1: string;
};

type RoutineWorkout = {
  icon: string;
  descricao: string;
};

type Routine = {
  _id: string;
  empresaId: string;
  usuarioId?: string;
  nivel?: Nivel;
  diasSemana: Day[];
  treinos?: Partial<Record<Day, RoutineWorkout>>;
};

// =========================================================
// CONSTANTES
// =========================================================

const DAYS: Day[] = ["SEG", "TER", "QUA", "QUI", "SEX", "SAB", "DOM"];

const TRAINING_ICONS: {
  key: string;
  label: string;
  icon: TrainingIconName;
}[] = [
  { key: "run", label: "Corrida", icon: "run" },
  { key: "bike", label: "Ciclismo", icon: "bike" },
  { key: "swim", label: "Natação", icon: "swim" },
  { key: "walk", label: "Caminhada", icon: "walk" },
  { key: "weight", label: "Musculação", icon: "dumbbell" },
];

const NIVEL_LABEL: Record<string, string> = {
  sem_nivel: "Sem nível",
  iniciante: "Iniciante",
  intermediario: "Intermediário",
  avancado: "Avançado",
};

const EMPTY_WORKOUT: Workout = {
  icon: "run",
  desc1: "",
};

// =========================================================
// CONVERSÃO DE DADOS
// =========================================================

function converterTreino(treino?: RoutineWorkout): Workout {
  if (!treino) {
    return { ...EMPTY_WORKOUT };
  }

  const iconValido = TRAINING_ICONS.some(
    (item) => item.icon === treino.icon
  );

  return {
    icon: iconValido
      ? (treino.icon as TrainingIconName)
      : "run",
    desc1: treino.descricao ?? "",
  };
}

// =========================================================
// COMPONENTE
// =========================================================

export default function AlunoVisita() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();

  const { user, usuarios } = useAuth();

  const isProfessor = user?.isProfessor ?? false;

  const alunoId = String(id);
  const aluno = usuarios.find((u) => String(u._id) === alunoId);

  const nivelAluno = aluno?.nivel as Nivel | undefined;

  // =========================================================
  // ESTADOS
  // =========================================================

  const [selectedDay, setSelectedDay] = useState<Day>("SEG");

  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState<Workout | null>(null);

  const [iconModalVisible, setIconModalVisible] = useState(false);

  const [generalRoutine, setGeneralRoutine] = useState<Routine | null>(null);
  const [personalRoutine, setPersonalRoutine] = useState<Routine | null>(null);

  const [loadingRoutine, setLoadingRoutine] = useState(false);
  const [savingRoutine, setSavingRoutine] = useState(false);

  // =========================================================
  // ROTINA ATUAL
  // =========================================================

  // A rotina particular tem prioridade.
  // Se não existir, utiliza a rotina geral do nível.

  const currentRoutine = personalRoutine ?? generalRoutine;

  const source = personalRoutine ? "individual" : "general";

  const currentWorkout = converterTreino(
    currentRoutine?.treinos?.[selectedDay]
  );

  const displayed = isEditing && draft ? draft : currentWorkout;

  // =========================================================
  // CARREGAR ROTINA GERAL E PARTICULAR
  // =========================================================

  useEffect(() => {
    let mounted = true;

    const carregarRotinas = async () => {
      if (!isProfessor || !aluno || !nivelAluno) {
        return;
      }

      try {
        setLoadingRoutine(true);

        const token = await SecureStore.getItemAsync("auth_token");

        if (!token) {
          Alert.alert(
            "Sessão expirada",
            "Faça login novamente para continuar."
          );
          return;
        }

        const headers = {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        };

        // -----------------------------------------------------
        // 1. BUSCAR ROTINAS GERAIS
        // -----------------------------------------------------

        const generalEndpoint = `${API_URL}/routines`;

        console.log("========== BUSCANDO ROTINA GERAL ==========");
        console.log("URL:", generalEndpoint);
        console.log("Nível do aluno:", nivelAluno);

        const generalResponse = await fetch(generalEndpoint, {
          method: "GET",
          headers,
        });

        const generalText = await generalResponse.text();

        console.log("Status rotina geral:", generalResponse.status);
        console.log("Resposta rotina geral:", generalText);

        if (!generalResponse.ok) {
          throw new Error(
            `Erro ${generalResponse.status}: ${
              generalText || "Não foi possível carregar as rotinas gerais."
            }`
          );
        }

        const generalData = generalText
          ? JSON.parse(generalText)
          : null;

        const generalRoutines: Routine[] = Array.isArray(generalData)
          ? generalData
          : generalData?.rotinas ?? [];

        const matchedGeneralRoutine =
          generalRoutines.find(
            (routine) => routine.nivel === nivelAluno
          ) ?? null;

        if (mounted) {
          setGeneralRoutine(matchedGeneralRoutine);
        }

        // -----------------------------------------------------
        // 2. BUSCAR ROTINA PARTICULAR DO ALUNO
        // -----------------------------------------------------

        const personalEndpoint =
          `${API_URL}/user-routines/${alunoId}`;

        console.log("========== BUSCANDO ROTINA PARTICULAR ==========");
        console.log("URL:", personalEndpoint);

        const personalResponse = await fetch(personalEndpoint, {
          method: "GET",
          headers,
        });

        const personalText = await personalResponse.text();

        console.log("Status rotina particular:", personalResponse.status);
        console.log("Resposta rotina particular:", personalText);

        // 404 significa que o aluno ainda não possui rotina particular.
        if (personalResponse.status === 404) {
          if (mounted) {
            setPersonalRoutine(null);
          }

          return;
        }

        if (!personalResponse.ok) {
          throw new Error(
            `Erro ${personalResponse.status}: ${
              personalText || "Não foi possível carregar a rotina particular."
            }`
          );
        }

        const personalData = personalText
          ? JSON.parse(personalText)
          : null;

        const receivedPersonalRoutine: Routine | null =
          personalData?.rotina ?? personalData ?? null;

        if (mounted) {
          setPersonalRoutine(
            receivedPersonalRoutine?._id
              ? receivedPersonalRoutine
              : null
          );
        }
      } catch (error) {
        console.error("Erro ao carregar rotinas:", error);

        if (mounted) {
          Alert.alert(
            "Erro",
            error instanceof Error
              ? error.message
              : "Não foi possível carregar as rotinas."
          );
        }
      } finally {
        if (mounted) {
          setLoadingRoutine(false);
        }
      }
    };

    carregarRotinas();

    return () => {
      mounted = false;
    };
  }, [alunoId, nivelAluno, isProfessor]);

  // =========================================================
  // INICIAR E CANCELAR EDIÇÃO
  // =========================================================

  const startEditing = () => {
    setDraft({ ...currentWorkout });
    setIsEditing(true);
  };

  const cancelEditing = () => {
    setIsEditing(false);
    setDraft(null);
    setIconModalVisible(false);
  };

  // =========================================================
  // SALVAR ROTINA PARTICULAR
  // =========================================================

  const saveEditing = async () => {
    if (!draft) return;

    if (!draft.desc1.trim()) {
      Alert.alert(
        "Atenção",
        "Informe a descrição do treino antes de salvar."
      );
      return;
    }

    try {
      setSavingRoutine(true);

      const token = await SecureStore.getItemAsync("auth_token");

      if (!token) {
        Alert.alert(
          "Sessão expirada",
          "Faça login novamente para continuar."
        );
        return;
      }

      if (!alunoId) {
        throw new Error("Não foi possível identificar o aluno.");
      }

      // -----------------------------------------------------
      // 1. DEFINIR A ROTINA BASE
      // -----------------------------------------------------

      // Se já existe uma rotina particular, utiliza ela.
      // Caso contrário, copia a rotina geral do nível.

      const baseRoutine = personalRoutine ?? generalRoutine;

      // -----------------------------------------------------
      // 2. COPIAR OS DIAS DA ROTINA BASE
      // -----------------------------------------------------

      const diasAtualizados: Day[] = baseRoutine
        ? [...(baseRoutine.diasSemana ?? [])]
        : [];

      if (!diasAtualizados.includes(selectedDay)) {
        diasAtualizados.push(selectedDay);
      }

      // -----------------------------------------------------
      // 3. COPIAR TODOS OS TREINOS EXISTENTES
      // -----------------------------------------------------

      const treinosAtualizados: Partial<
        Record<Day, RoutineWorkout>
      > = {
        ...(baseRoutine?.treinos ?? {}),
      };

      // Altera somente o dia selecionado.
      treinosAtualizados[selectedDay] = {
        icon: draft.icon,
        descricao: draft.desc1.trim(),
      };

      // -----------------------------------------------------
      // 4. DEFINIR ENDPOINT E MÉTODO
      // -----------------------------------------------------

      const isUpdating = Boolean(personalRoutine);

      const endpoint = isUpdating
        ? `${API_URL}/user-routines/${alunoId}`
        : `${API_URL}/user-routines`;

      const method = isUpdating ? "PUT" : "POST";

      // Na criação, informa o usuarioId.
      // Na atualização, o ID já está na URL.

      const body = isUpdating
        ? {
            diasSemana: diasAtualizados,
            treinos: treinosAtualizados,
          }
        : {
            usuarioId: alunoId,
            diasSemana: diasAtualizados,
            treinos: treinosAtualizados,
          };

      console.log("========== SALVANDO ROTINA PARTICULAR ==========");
      console.log("Método:", method);
      console.log("Endpoint:", endpoint);
      console.log("Dados enviados:", JSON.stringify(body, null, 2));

      // -----------------------------------------------------
      // 5. ENVIAR PARA O BACKEND
      // -----------------------------------------------------

      const response = await fetch(endpoint, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });

      const responseText = await response.text();

      console.log("Status do salvamento:", response.status);
      console.log("Resposta do salvamento:", responseText);

      if (!response.ok) {
        throw new Error(
          `Erro ${response.status}: ${
            responseText || "Não foi possível salvar a rotina."
          }`
        );
      }

      const responseData = responseText
        ? JSON.parse(responseText)
        : null;

      const savedRoutine: Routine =
        responseData?.rotina ?? responseData;

      if (!savedRoutine?._id) {
        throw new Error(
          "A API não retornou a rotina particular salva corretamente."
        );
      }

      // -----------------------------------------------------
      // 6. ATUALIZAR ESTADO LOCAL
      // -----------------------------------------------------

      setPersonalRoutine(savedRoutine);

      setIsEditing(false);
      setDraft(null);
      setIconModalVisible(false);

      Alert.alert(
        "Sucesso",
        isUpdating
          ? `Treino de ${selectedDay} atualizado com sucesso!`
          : "Rotina particular criada com sucesso!"
      );
    } catch (error) {
      console.error("Erro ao salvar rotina particular:", error);

      Alert.alert(
        "Erro",
        error instanceof Error
          ? error.message
          : "Não foi possível salvar a rotina."
      );
    } finally {
      setSavingRoutine(false);
    }
  };

  // =========================================================
  // SELECIONAR ÍCONE
  // =========================================================

  const selectTrainingIcon = (iconName: TrainingIconName) => {
    if (!isEditing) return;

    setDraft((previous) =>
      previous
        ? {
            ...previous,
            icon: iconName,
          }
        : previous
    );

    setIconModalVisible(false);
  };

  // =========================================================
  // TELA
  // =========================================================

  return (
    <SafeAreaView style={styles.safe} edges={["top", "left", "right"]}>
      {/* HEADER */}

      <View style={styles.header}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => router.back()}
        >
          <Feather name="arrow-left" size={20} color="#333" />
        </TouchableOpacity>

        <Text style={styles.headerTitle}>
          Pulsação Assessoria Esportiva
        </Text>

        <Link href="/(auth)/alunos" asChild>
          <TouchableOpacity>
            <Image
              source={require("../../../assets/images/logo.png")}
              style={styles.logo}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </Link>
      </View>

      {!aluno ? (
        <Text style={styles.emptyText}>
          Aluno não encontrado.
        </Text>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {/* FOTO DE CAPA */}

          <View style={styles.coverBox}>
            <Image
              source={
                aluno.foto
                  ? { uri: aluno.foto }
                  : require("../../../assets/images/background.jpg")
              }
              style={styles.coverImage}
              resizeMode="cover"
            />

            <View style={styles.coverName}>
              <Text style={styles.coverNameText}>
                {aluno.nome}
              </Text>
            </View>
          </View>

          {isProfessor ? (
            /* PROFESSOR: CRONOGRAMA EDITÁVEL */

            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <Text style={styles.cardTitle}>
                  CRONOGRAMA DE TREINO
                </Text>

                {isEditing ? (
                  <View style={styles.editActionsRow}>
                    <TouchableOpacity
                      style={styles.iconActionBtn}
                      onPress={cancelEditing}
                      disabled={savingRoutine}
                    >
                      <Feather
                        name="x"
                        size={18}
                        color="#E63946"
                      />
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.iconActionBtn}
                      onPress={saveEditing}
                      disabled={savingRoutine}
                    >
                      <Feather
                        name="check"
                        size={18}
                        color={savingRoutine ? "#999" : "#2A9D62"}
                      />
                    </TouchableOpacity>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.editBtn}
                    onPress={startEditing}
                    disabled={loadingRoutine || savingRoutine}
                  >
                    <Feather
                      name="edit-2"
                      size={16}
                      color="#ED5514"
                    />
                  </TouchableOpacity>
                )}
              </View>

              {/* DIAS DA SEMANA */}

              <View style={styles.daysRow}>
                {DAYS.map((day) => (
                  <TouchableOpacity
                    key={day}
                    disabled={isEditing || loadingRoutine}
                    style={[
                      styles.dayBtn,
                      selectedDay === day && styles.dayBtnActive,
                    ]}
                    onPress={() => setSelectedDay(day)}
                  >
                    <Text
                      style={[
                        styles.dayText,
                        selectedDay === day && styles.dayTextActive,
                      ]}
                    >
                      {day}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

              {/* TREINO */}

              <View style={styles.workoutRow}>
                <TouchableOpacity
                  style={styles.workoutIconBox}
                  onPress={() => {
                    if (isEditing) {
                      setIconModalVisible(true);
                    }
                  }}
                  activeOpacity={isEditing ? 0.7 : 1}
                >
                  <MaterialCommunityIcons
                    name={displayed.icon}
                    size={32}
                    color="#ED5514"
                  />
                </TouchableOpacity>

                <View style={styles.workoutInfo}>
                  {isEditing ? (
                    <TextInput
                      multiline
                      numberOfLines={3}
                      style={styles.workoutInput}
                      value={draft?.desc1 ?? ""}
                      onChangeText={(text) =>
                        setDraft((previous) =>
                          previous
                            ? { ...previous, desc1: text }
                            : previous
                        )
                      }
                      placeholder="Descrição do treino"
                      placeholderTextColor="#999"
                    />
                  ) : (
                    <Text style={styles.workoutDesc}>
                      {loadingRoutine
                        ? "Carregando rotina..."
                        : currentWorkout.desc1 ||
                          "Nenhum treino cadastrado"}
                    </Text>
                  )}
                </View>
              </View>

              {/* ORIGEM DA ROTINA */}

              <Text style={styles.sourceText}>
                {loadingRoutine
                  ? "Carregando rotina..."
                  : source === "individual"
                    ? "Rotina particular do aluno"
                    : "Rotina geral do nível"}
              </Text>

              {!loadingRoutine && !generalRoutine && !personalRoutine && (
                <Text style={styles.emptyRoutineText}>
                  Nenhuma rotina cadastrada para este nível.
                </Text>
              )}
            </View>
          ) : (
            /* ALUNO VISITANTE: SOMENTE LEITURA */

            <View style={styles.card}>
              <Text style={styles.nivelText}>
                Nível: {NIVEL_LABEL[aluno.nivel ?? "sem_nivel"]}
              </Text>
            </View>
          )}
        </ScrollView>
      )}

      {/* TAB BAR */}

      <View style={styles.tabBar}>
        <Link href="../(auth)/home" asChild>
          <TouchableOpacity style={styles.tabItem}>
            <Image
              source={require("../../../assets/images/home_icon.png")}
              style={styles.tabIcon}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </Link>

        <Link href="/(auth)/mural" asChild>
          <TouchableOpacity style={styles.tabItem}>
            <Image
              source={require("../../../assets/images/sino_icon.png")}
              style={styles.tabIcon}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </Link>

        <Link
          href={
            isProfessor
              ? "/(auth)/perfilpro"
              : "/(auth)/perfil-aluno"
          }
          asChild
        >
          <TouchableOpacity style={styles.tabItem}>
            <Image
              source={require("../../../assets/images/perfil_icon.png")}
              style={styles.tabIcon}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </Link>
      </View>

      {/* MODAL DE ÍCONES */}

      <Modal
        visible={iconModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setIconModalVisible(false)}
      >
        <TouchableOpacity
          style={styles.modalOverlay}
          activeOpacity={1}
          onPress={() => setIconModalVisible(false)}
        >
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>
              Tipo de treino
            </Text>

            <View style={styles.modalIconsGrid}>
              {TRAINING_ICONS.map((item) => (
                <TouchableOpacity
                  key={item.key}
                  style={styles.modalIconItem}
                  onPress={() => selectTrainingIcon(item.icon)}
                >
                  <View style={styles.modalIconCircle}>
                    <MaterialCommunityIcons
                      name={item.icon}
                      size={28}
                      color="#ED5514"
                    />
                  </View>

                  <Text style={styles.modalIconLabel}>
                    {item.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        </TouchableOpacity>
      </Modal>
    </SafeAreaView>
  );
}

// =========================================================
// ESTILOS
// =========================================================

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f2f2f2" },

  emptyText: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: "#777",
    textAlign: "center",
    marginTop: 30,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#fff",
    paddingHorizontal: 8,
    paddingVertical: 5,
    marginHorizontal: 16,
    marginTop: 20,
    borderRadius: 6,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },

  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#ddd",
    alignItems: "center",
    justifyContent: "center",
  },

  headerTitle: {
    flex: 1,
    textAlign: "center",
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: "#333",
    marginHorizontal: 8,
  },

  logo: { width: 44, height: 44, borderRadius: 6 },

  scroll: { paddingBottom: 24 },

  coverBox: {
    marginTop: 16,
    position: "relative",
    paddingHorizontal: 16,
  },

  coverImage: {
    width: "100%",
    height: 418,
    alignSelf: "center",
    borderRadius: 6,
  },

  coverName: {
    position: "absolute",
    bottom: 30,
    left: 40,
    borderRadius: 6,
    backgroundColor: "rgba(0, 0, 0, 0.63)",
    paddingHorizontal: 15,
    paddingVertical: 6,
  },

  coverNameText: {
    fontFamily: "Inter_400Regular",
    fontSize: 16,
    color: "#fff",
  },

  card: {
    backgroundColor: "#fff",
    borderRadius: 6,
    margin: 16,
    marginTop: 12,
    padding: 16,
    shadowColor: "#000",
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },

  nivelText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
    color: "#333",
  },

  cardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
  },

  cardTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 14,
    color: "#1a1a1a",
    letterSpacing: 0.5,
  },

  editBtn: {
    width: 40,
    height: 40,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#eee",
    alignItems: "center",
    justifyContent: "center",
  },

  editActionsRow: {
    flexDirection: "row",
    gap: 8,
  },

  iconActionBtn: {
    width: 40,
    height: 40,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#eee",
    alignItems: "center",
    justifyContent: "center",
  },

  daysRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 16,
  },

  dayBtn: {
    width: 42,
    height: 44,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#ED5514",
    alignItems: "center",
    justifyContent: "center",
  },

  dayBtnActive: {
    backgroundColor: "#ED5514",
    borderColor: "#ED5514",
  },

  dayText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
    color: "#555",
  },

  dayTextActive: { color: "#fff" },

  workoutRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },

  workoutIconBox: {
    width: 74,
    height: 74,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: "#ED5514",
    alignItems: "center",
    justifyContent: "center",
  },

  workoutInfo: { flex: 1 },

  workoutDesc: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: "#333",
  },

  workoutInput: {
    fontFamily: "Inter_400Regular",
    fontSize: 14,
    color: "#333",
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
    paddingVertical: 4,
    marginBottom: 6,
  },

  sourceText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    color: "#ED5514",
    marginTop: 10,
  },

  emptyRoutineText: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    color: "#777",
    marginTop: 8,
  },

  tabBar: {
    flexDirection: "row",
    justifyContent: "space-around",
    alignItems: "center",
    paddingVertical: 12,
    paddingBottom: 34,
    backgroundColor: "#fff",
  },

  tabItem: {
    width: 50,
    height: 50,
    backgroundColor: "#fff",
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 5,
  },

  tabIcon: { width: 25 },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    alignItems: "center",
    justifyContent: "center",
  },

  modalCard: {
    width: "85%",
    backgroundColor: "#fff",
    borderRadius: 10,
    padding: 20,
  },

  modalTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 16,
    color: "#1a1a1a",
    marginBottom: 16,
    textAlign: "center",
  },

  modalIconsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
  },

  modalIconItem: {
    width: "30%",
    alignItems: "center",
    marginBottom: 16,
  },

  modalIconCircle: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: "#ED5514",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },

  modalIconLabel: {
    fontFamily: "Inter_400Regular",
    fontSize: 11,
    color: "#333",
    textAlign: "center",
  },
});
