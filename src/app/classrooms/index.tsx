import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Building,
  Check,
  DoorOpen,
  Edit2,
  FlaskConical,
  GraduationCap,
  Plus,
  RefreshCw,
  Search,
  Users,
} from 'lucide-react-native';
import { useAuth } from '../../providers/AuthProvider';
import { supabase } from '../../lib/supabase';
import { errorMessage } from '../../lib/campus';
import { Classroom, ClassroomType } from '../../lib/database.types';
import { colors, contentLayout, layout, palettes, radius, space, type } from '../../theme/tokens';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

const ROOM_TYPES: { label: string; value: ClassroomType; desc: string; icon: any }[] = [
  { label: 'Classroom', value: 'classroom', desc: 'Standard lecture room', icon: GraduationCap },
  { label: 'Lab', value: 'lab', desc: 'Computer / Science laboratory', icon: FlaskConical },
  { label: 'Class + Lab', value: 'class_and_lab', desc: 'Hybrid classroom and lab', icon: Building },
];

export default function ClassroomsScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { profile } = useAuth();

  const [classrooms, setClassrooms] = useState<Classroom[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<ClassroomType | 'all'>('all');

  // Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [editingRoom, setEditingRoom] = useState<Classroom | null>(null);
  const [roomCode, setRoomCode] = useState('');
  const [name, setName] = useState('');
  const [roomType, setRoomType] = useState<ClassroomType>('classroom');
  const [capacity, setCapacity] = useState('60');
  const [building, setBuilding] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  const canManage = useMemo(() => {
    return profile?.role === 'admin' || profile?.role === 'office_staff' || profile?.role === 'dept_coordinator';
  }, [profile?.role]);

  const fetchClassrooms = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from('classrooms')
        .select('*')
        .order('room_code', { ascending: true });

      if (error) throw error;
      setClassrooms(data || []);
    } catch (err: any) {
      console.error('Failed to fetch classrooms:', err);
      Alert.alert('Error', err.message || 'Failed to load classrooms');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchClassrooms();
  }, [fetchClassrooms]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchClassrooms();
  };

  const openCreateModal = () => {
    setEditingRoom(null);
    setRoomCode('');
    setName('');
    setRoomType('classroom');
    setCapacity('60');
    setBuilding('');
    setModalVisible(true);
  };

  const openEditModal = (room: Classroom) => {
    setEditingRoom(room);
    setRoomCode(room.room_code);
    setName(room.name);
    setRoomType(room.room_type);
    setCapacity(String(room.capacity || 60));
    setBuilding(room.building || '');
    setModalVisible(true);
  };

  const handleSave = async () => {
    if (!canManage || saving || deleting) return;
    if (!name.trim()) {
      Alert.alert('Validation Error', 'Please enter a room name');
      return;
    }

    const capNum = parseInt(capacity.trim(), 10);
    if (isNaN(capNum) || capNum <= 0) {
      Alert.alert('Validation Error', 'Please enter a valid positive capacity number');
      return;
    }

    if (!editingRoom && !roomCode.trim()) {
      Alert.alert('Validation Error', 'Please enter a unique room code (e.g. CR-101, LAB-A)');
      return;
    }

    setSaving(true);
    try {
      if (editingRoom) {
        // Edit room: room_code is immutable once created
        const { error } = await supabase
          .from('classrooms')
          .update({
            name: name.trim(),
            room_type: roomType,
            capacity: capNum,
            building: building.trim() || null,
            updated_at: new Date().toISOString(),
          })
          .eq('id', editingRoom.id);

        if (error) throw error;
        Alert.alert('Success', 'Classroom updated successfully');
      } else {
        // Create new room with unique code
        const formattedCode = roomCode.trim().toUpperCase();
        const { error } = await supabase
          .from('classrooms')
          .insert({
            room_code: formattedCode,
            name: name.trim(),
            room_type: roomType,
            capacity: capNum,
            building: building.trim() || null,
          });

        if (error) {
          if (error.code === '23505') {
            throw new Error(`A room with code "${formattedCode}" already exists. Room codes must be unique.`);
          }
          throw error;
        }
        Alert.alert('Success', `Classroom ${formattedCode} registered successfully`);
      }

      setModalVisible(false);
      fetchClassrooms();
    } catch (err: any) {
      console.error('Error saving classroom:', err);
      Alert.alert('Save Failed', err.message || 'Could not save classroom');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (room: Classroom) => {
    if (!canManage || deleting || saving || confirmDeleteId !== room.id) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const { data, error } = await supabase.from('classrooms').delete().eq('id', room.id).select('id').single();
      if (error) throw error;
      setClassrooms((current) => current.filter((item) => item.id !== data.id));
      setConfirmDeleteId(null);
      await fetchClassrooms();
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  };

  const filteredClassrooms = useMemo(() => {
    return classrooms.filter((r) => {
      const matchesSearch =
        r.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.room_code.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (r.building && r.building.toLowerCase().includes(searchQuery.toLowerCase()));
      const matchesType = filterType === 'all' || r.room_type === filterType;
      return matchesSearch && matchesType;
    });
  }, [classrooms, searchQuery, filterType]);

  const getTypeBadge = (type: ClassroomType) => {
    switch (type) {
      case 'lab':
        return { label: 'Lab', color: colors.inkPrimary, bg: colors.bgSubtle, border: colors.controlBorder };
      case 'class_and_lab':
        return { label: 'Class + Lab', color: colors.inkPrimary, bg: colors.bgSubtle, border: colors.controlBorder };
      case 'classroom':
      default:
        return { label: 'Classroom', color: colors.inkPrimary, bg: colors.bgSubtle, border: colors.controlBorder };
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={[styles.header, { paddingTop: insets.top + space.md }]}>
        <TouchableOpacity
          onPress={() => router.back()}
          style={styles.backButton}
          accessibilityLabel="Go back"
        >
          <ArrowLeft size={22} color={colors.inkPrimary} />
        </TouchableOpacity>
        <View style={styles.headerTitleWrap}>
          <Text style={styles.headerTitle}>Classroom Management</Text>
          <Text style={styles.headerSubtitle}>Physical rooms & labs for timetable allotment</Text>
        </View>
        {canManage && (
          <TouchableOpacity
            {...{ dataSet: { themeButton: 'primary' } }}
            style={styles.createBtn}
            onPress={openCreateModal}
            accessibilityLabel="Add new classroom"
          >
            <Plus size={18} color={colors.onAction} />
            <Text style={styles.createBtnText}>Add</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Search and Filters */}
      <View style={styles.searchSection}>
        <View style={styles.searchBar}>
          <Search size={18} color={colors.inkSecondary} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by code, room name, building..."
            selectionColor={colors.selection}
            placeholderTextColor={colors.inkSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
        </View>

        <ScrollView
          indicatorStyle="black"
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          <TouchableOpacity
            style={[styles.filterChip, filterType === 'all' && styles.filterChipActive]}
            onPress={() => setFilterType('all')}
          >
            <Text style={[styles.filterChipText, filterType === 'all' && styles.filterChipTextActive]}>
              All ({classrooms.length})
            </Text>
          </TouchableOpacity>
          {ROOM_TYPES.map((t) => (
            <TouchableOpacity
              key={t.value}
              style={[styles.filterChip, filterType === t.value && styles.filterChipActive]}
              onPress={() => setFilterType(t.value)}
            >
              <Text
                style={[
                  styles.filterChipText,
                  filterType === t.value && styles.filterChipTextActive,
                ]}
              >
                {t.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {/* Main List */}
      {loading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={colors.brandPrimary} />
          <Text style={styles.loadingText}>Loading registered classrooms...</Text>
        </View>
      ) : (
        <ScrollView
          indicatorStyle="black"
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {filteredClassrooms.length === 0 ? (
            <View style={styles.emptyCard}>
              <DoorOpen size={48} color={colors.inkSecondary} />
              <Text style={styles.emptyTitle}>No Classrooms Found</Text>
              <Text style={styles.emptyDesc}>
                {searchQuery
                  ? 'No classrooms matched your filter or search query.'
                  : 'No classrooms registered yet. Staff can click "+ Add" above to register physical rooms and labs.'}
              </Text>
              {canManage && (
                <TouchableOpacity {...{ dataSet: { themeButton: 'primary' } }} style={styles.addFirstBtn} onPress={openCreateModal}>
                  <Plus size={18} color={colors.onAction} />
                  <Text style={styles.addFirstBtnText}>Register First Classroom</Text>
                </TouchableOpacity>
              )}
            </View>
          ) : (
            filteredClassrooms.map((room) => {
              const badge = getTypeBadge(room.room_type);
              return (
                <View key={room.id} style={styles.roomCard}>
                  <View style={styles.roomCardHeader}>
                    <View style={styles.roomCodeBadge}>
                      <Text style={styles.roomCodeText}>{room.room_code}</Text>
                    </View>
                    <View
                      style={[
                        styles.typeBadge,
                        { backgroundColor: badge.bg, borderColor: badge.border },
                      ]}
                    >
                      <Text style={[styles.typeBadgeText, { color: badge.color }]}>
                        {badge.label}
                      </Text>
                    </View>
                  </View>

                  <Text style={styles.roomName}>{room.name}</Text>

                  <View style={styles.roomMetaRow}>
                    <View style={styles.metaItem}>
                      <Users size={16} color={colors.inkSecondary} />
                      <Text style={styles.metaText}>Capacity: {room.capacity} seats</Text>
                    </View>
                    {room.building && (
                      <View style={styles.metaItem}>
                        <Building size={16} color={colors.inkSecondary} />
                        <Text style={styles.metaText}>{room.building}</Text>
                      </View>
                    )}
                  </View>

                  <View style={styles.roomCardFooter}>
                    <Text style={styles.usageHint}>
                      Used for timetable conflict detection and scheduling
                    </Text>
                    {canManage && (
                      <TouchableOpacity
                        style={styles.editBtn}
                        disabled={deleting}
                        onPress={() => openEditModal(room)}
                      >
                        <Edit2 size={15} color={colors.brandPrimary} />
                        <Text style={styles.editBtnText}>Edit</Text>
                      </TouchableOpacity>
                    )}
                  </View>
                  {canManage && (
                    <View>
                      {confirmDeleteId === room.id ? (
                        <>
                          <Text>Delete {room.room_code}? Existing timetable entries will still show this room code.</Text>
                          {deleteError ? <Text accessibilityRole="alert">{deleteError}</Text> : null}
                          <View style={styles.roomCardFooter}>
                            <TouchableOpacity style={styles.editBtn} disabled={deleting} onPress={() => setConfirmDeleteId(null)}>
                              <Text>Cancel</Text>
                            </TouchableOpacity>
                            <TouchableOpacity style={styles.editBtn} disabled={deleting} onPress={() => void handleDelete(room)}>
                              <Text style={{ color: colors.danger }}>{deleting ? 'Deleting…' : 'Confirm delete'}</Text>
                            </TouchableOpacity>
                          </View>
                        </>
                      ) : (
                        <TouchableOpacity style={[styles.editBtn, { alignSelf: 'flex-end' }]} disabled={deleting || saving} onPress={() => {
                          setDeleteError('');
                          setConfirmDeleteId(room.id);
                        }}>
                          <Text style={{ color: colors.danger }}>Delete</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Add / Edit Classroom Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  {editingRoom ? `Edit ${editingRoom.room_code}` : 'Register Classroom'}
                </Text>
                <Text style={styles.modalSubtitle}>
                  {editingRoom
                    ? 'Room code is fixed. You can update room type, name, and capacity.'
                    : 'Add a new classroom or lab available for timetable slotting.'}
                </Text>
              </View>
            </View>

            <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
              {/* Room Code */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>
                  Room Code (Unique ID) <Text style={styles.requiredStar}>*</Text>
                </Text>
                <TextInput
                  style={[styles.input, editingRoom && styles.inputDisabled]}
                  value={roomCode}
                  onChangeText={setRoomCode}
                  placeholder="e.g. CR-101, LAB-B, SEMINAR-1"
                  selectionColor={colors.selection}
                  placeholderTextColor={colors.inkSecondary}
                  autoCapitalize="characters"
                  editable={!editingRoom}
                />
                {editingRoom && (
                  <Text style={styles.inputHint}>
                    Room code cannot be changed once created to preserve historical timetable records.
                  </Text>
                )}
              </View>

              {/* Room Type Selection */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>
                  Room Classification <Text style={styles.requiredStar}>*</Text>
                </Text>
                <View style={styles.typeSelectorGrid}>
                  {ROOM_TYPES.map((t) => {
                    const IconComponent = t.icon;
                    const isSelected = roomType === t.value;
                    return (
                      <TouchableOpacity
                        key={t.value}
                        style={[styles.typeOptionCard, isSelected && styles.typeOptionSelected]}
                        onPress={() => setRoomType(t.value)}
                      >
                        <View style={styles.typeOptionHeader}>
                          <IconComponent
                            size={18}
                            color={isSelected ? colors.inkPrimary : colors.brandPrimary}
                          />
                          {isSelected && <Check size={16} color={colors.brandPrimary} />}
                        </View>
                        <Text
                          style={[
                            styles.typeOptionLabel,
                            isSelected && styles.typeOptionLabelSelected,
                          ]}
                        >
                          {t.label}
                        </Text>
                        <Text style={styles.typeOptionDesc}>{t.desc}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              </View>

              {/* Room Name */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>
                  Display Name <Text style={styles.requiredStar}>*</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  value={name}
                  onChangeText={setName}
                  placeholder="e.g. Computer Science Lab 1, Lecture Hall 201"
                  selectionColor={colors.selection}
                  placeholderTextColor={colors.inkSecondary}
                />
              </View>

              {/* Capacity */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>
                  Seating Capacity <Text style={styles.requiredStar}>*</Text>
                </Text>
                <TextInput
                  style={styles.input}
                  value={capacity}
                  onChangeText={setCapacity}
                  placeholder="e.g. 60"
                  selectionColor={colors.selection}
                  placeholderTextColor={colors.inkSecondary}
                  keyboardType="numeric"
                />
              </View>

              {/* Building / Wing */}
              <View style={styles.formGroup}>
                <Text style={styles.inputLabel}>Building / Block / Wing (Optional)</Text>
                <TextInput
                  style={styles.input}
                  value={building}
                  onChangeText={setBuilding}
                  placeholder="e.g. Science Block, Academic Wing A"
                  selectionColor={colors.selection}
                  placeholderTextColor={colors.inkSecondary}
                />
              </View>
            </ScrollView>

            {/* Modal Actions */}
            <View style={styles.modalFooter}>
              <TouchableOpacity
                {...{ dataSet: { themeButton: 'secondary' } }}
                style={styles.cancelBtn}
                onPress={() => setModalVisible(false)}
                disabled={saving}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                {...{ dataSet: { themeButton: 'primary' } }}
                style={[styles.saveBtn, saving && styles.btnDisabled]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator size="small" color={colors.onAction} />
                ) : (
                  <Text style={styles.saveBtnText}>
                    {editingRoom ? 'Update Classroom' : 'Create Classroom'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: palettes.light.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: space.md,
    paddingBottom: space.md,
    backgroundColor: palettes.light.surface,
    borderBottomWidth: 1,
    borderBottomColor: palettes.light.divider,
  },
  backButton: {
    padding: 8,
    marginRight: 8,
    borderRadius: 8,
  },
  headerTitleWrap: {
    flex: 1,
    minWidth: 160,
  },
  headerTitle: {
    ...type.title,
    color: palettes.light.text,
  },
  headerSubtitle: {
    fontSize: 12,
    color: colors.inkSecondary,
    marginTop: 2,
  },
  createBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.pillActiveBg,
    minHeight: layout.minHitTarget,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: radius.control,
    gap: 4,
  },
  createBtnText: {
    color: colors.onAction,
    fontWeight: '600',
    fontSize: 14,
  },
  searchSection: {
    backgroundColor: colors.bgSurface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.controlBorder,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.controlBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: colors.inkPrimary,
    padding: 0,
  },
  filterRow: {
    flexDirection: 'row',
    gap: 8,
  },
  filterChip: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: colors.bgSubtle,
    borderWidth: 1,
    borderColor: colors.controlBorder,
  },
  filterChipActive: {
    backgroundColor: colors.bgSubtle,
    borderColor: colors.brandPrimary,
  },
  filterChipText: {
    fontSize: 13,
    color: colors.inkSecondary,
    fontWeight: '500',
  },
  filterChipTextActive: {
    color: colors.inkPrimary,
    fontWeight: '600',
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    marginTop: 12,
    color: colors.inkSecondary,
    fontSize: 14,
  },
  listContent: {
    width: '100%',
    maxWidth: contentLayout.maxWidth,
    alignSelf: 'center',
    padding: space.md,
    gap: space.sm,
    paddingBottom: space.xxl,
  },
  emptyCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: 12,
    padding: 32,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.controlBorder,
    marginTop: 20,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.inkPrimary,
    marginTop: 12,
  },
  emptyDesc: {
    fontSize: 13,
    color: colors.inkSecondary,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 18,
    maxWidth: 280,
  },
  addFirstBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.pillActiveBg,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    gap: 6,
    marginTop: 18,
  },
  addFirstBtnText: {
    color: colors.onAction,
    fontWeight: '600',
    fontSize: 14,
  },
  roomCard: {
    backgroundColor: colors.bgSurface,
    borderRadius: radius.panel,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.controlBorder,
  },
  roomCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  roomCodeBadge: {
    backgroundColor: colors.pillActiveBg,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  roomCodeText: {
    color: colors.onAction,
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  typeBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  typeBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  roomName: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.inkPrimary,
    marginBottom: 8,
  },
  roomMetaRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 12,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  metaText: {
    fontSize: 13,
    color: colors.inkSecondary,
  },
  roomCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: colors.controlBorder,
    paddingTop: 10,
  },
  usageHint: {
    fontSize: 11,
    color: colors.inkSecondary,
    flex: 1,
    marginRight: 10,
  },
  editBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: colors.bgSubtle,
    gap: 4,
  },
  editBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkPrimary,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: colors.scrim,
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: colors.bgSurface,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    paddingBottom: 24,
  },
  modalHeader: {
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: colors.controlBorder,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.inkPrimary,
  },
  modalSubtitle: {
    fontSize: 13,
    color: colors.inkSecondary,
    marginTop: 4,
  },
  modalBody: {
    padding: 20,
  },
  formGroup: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.inkPrimary,
    marginBottom: 6,
  },
  requiredStar: {
    color: colors.danger,
  },
  input: {
    backgroundColor: colors.bgSurface,
    borderWidth: 1,
    borderColor: colors.controlBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.inkPrimary,
  },
  inputDisabled: {
    backgroundColor: colors.bgSubtle,
    color: colors.inkSecondary,
  },
  inputHint: {
    fontSize: 11,
    color: colors.inkSecondary,
    marginTop: 4,
  },
  typeSelectorGrid: {
    gap: 8,
  },
  typeOptionCard: {
    borderWidth: 1,
    borderColor: colors.controlBorder,
    borderRadius: 8,
    padding: 12,
    backgroundColor: colors.bgSurface,
  },
  typeOptionSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.bgSubtle,
  },
  typeOptionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  typeOptionLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.inkPrimary,
  },
  typeOptionLabelSelected: {
    color: colors.inkPrimary,
  },
  typeOptionDesc: {
    fontSize: 12,
    color: colors.inkSecondary,
    marginTop: 2,
  },
  modalFooter: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.controlBorder,
    gap: 12,
  },
  cancelBtn: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.brandPrimary,
  },
  cancelBtnText: {
    fontSize: 14,
    color: colors.inkSecondary,
    fontWeight: '600',
  },
  saveBtn: {
    backgroundColor: colors.pillActiveBg,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    minHeight: layout.minHitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    color: colors.onAction,
    fontWeight: '600',
  },
  btnDisabled: {
    opacity: 0.6,
  },
});
