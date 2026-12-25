import {
  collection,
  doc,
  getDocs,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  query,
  orderBy
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage } from '../config/firebase';
import { EmployeeMaster, EmployeeMasterFormData } from '../types/employee';
import { NumberingSeriesService } from './numberingSeriesService';
import { queryCache } from '../utils/queryCache';

export const EMPLOYEE_COLLECTION = 'employeeMaster';
const EMPLOYEES_CACHE_KEY = 'employees:all';

// Helper to convert Firestore timestamp or date string to Date
export const parseFirestoreDate = (val: any): Date => {
  if (!val) return new Date();
  if (val.toDate && typeof val.toDate === 'function') {
    return val.toDate();
  }
  if (val.seconds) {
    return new Date(val.seconds * 1000);
  }
  if (typeof val === 'string' || typeof val === 'number') {
    return new Date(val);
  }
  return new Date();
};

export class EmployeeService {
  static getCachedEmployees(ttlMs: number = 120_000): EmployeeMaster[] | null {
    return queryCache.getCachedSync<EmployeeMaster[]>(EMPLOYEES_CACHE_KEY, ttlMs);
  }

  /**
   * Fetch all employees live from Firestore.
   * Returns empty array if no records exist in Firestore.
   */
  static async getEmployees(): Promise<EmployeeMaster[]> {
    try {
      return await queryCache.getOrFetch(
        EMPLOYEES_CACHE_KEY,
        async () => {
          const q = query(collection(db, EMPLOYEE_COLLECTION), orderBy('employeeId', 'asc'));
          const querySnapshot = await getDocs(q);

          if (!querySnapshot.empty) {
            const fetched: EmployeeMaster[] = [];
            querySnapshot.forEach((d) => {
              const data = d.data();
              fetched.push({
                id: d.id,
                employeeId: data.employeeId || '',
                employeeCode: data.employeeCode || '',
                fullName: data.fullName || '',
                fatherName: data.fatherName || '',
                dateOfBirth: data.dateOfBirth || '',
                employeeType: data.employeeType || 'Monthly Salary',
                employmentStatus: data.employmentStatus || 'Active',
                gender: data.gender || 'Male',
                mobileNumber: data.mobileNumber || '',
                alternateMobile: data.alternateMobile || '',
                email: data.email || '',
                address: data.address || '',
                state: data.state || '',
                pincode: data.pincode || '',
                bloodGroup: data.bloodGroup || '',
                aadharNumber: data.aadharNumber || '',
                panNumber: data.panNumber || '',
                uanNumber: data.uanNumber || '',
                esiNumber: data.esiNumber || '',
                aadharPhotoUrl: data.aadharPhotoUrl || '',
                personPhotoUrl: data.personPhotoUrl || '',
                emergencyContactName: data.emergencyContactName || '',
                emergencyContactNumber: data.emergencyContactNumber || '',
                department: data.department || '',
                designation: data.designation || '',
                reportingManager: data.reportingManager || '',
                shift: data.shift || '',
                monthlyIncome: data.monthlyIncome || '',
                dailyWages: data.dailyWages || '',
                houseRentAllowance: data.houseRentAllowance || '',
                specialAllowance: data.specialAllowance || '',
                salaryAdvance: data.salaryAdvance || '',
                dateOfJoining: data.dateOfJoining || '',
                workLocation: data.workLocation || '',
                accountNumber: data.accountNumber || '',
                ifscCode: data.ifscCode || '',
                bankBranch: data.bankBranch || '',
                createdBy: data.createdBy || '',
                createdAt: parseFirestoreDate(data.createdAt),
                updatedAt: parseFirestoreDate(data.updatedAt)
              });
            });
            return fetched;
          }
          return [];
        },
        { ttlMs: 120_000 }
      );
    } catch (error) {
      console.warn('Could not read from Firestore employeeMaster collection:', error);
    }

    return [];
  }

  /**
   * Auto-generate next sequential Employee ID starting from EMP0001
   * (e.g. EMP0001, EMP0002, EMP0003...)
   */
  static generateNextEmployeeId(existingEmployees: EmployeeMaster[]): string {
    void NumberingSeriesService.ensureLoaded();
    const cfg = NumberingSeriesService.getConfigSync('employee');
    const regex = NumberingSeriesService.buildMatchRegex(cfg);
    let maxNum = cfg.currentCounter || 0;
    existingEmployees.forEach((emp) => {
      if (emp.employeeId) {
        const match = emp.employeeId.match(regex);
        if (match) {
          const num = parseInt(match[1], 10);
          if (!isNaN(num) && num > maxNum) {
            maxNum = num;
          }
        }
      }
    });

    const nextNum = maxNum + 1;
    return NumberingSeriesService.formatNumber(cfg, nextNum);
  }

  /**
   * Create new Employee in Firestore
   */
  static async createEmployee(
    formData: EmployeeMasterFormData,
    userEmail: string
  ): Promise<EmployeeMaster> {
    const docRef = doc(collection(db, EMPLOYEE_COLLECTION));
    const now = new Date();

    const newEmployee: Record<string, any> = {
      ...formData,
      employeeCode: formData.employeeCode || '',
      createdBy: userEmail || 'admin@perlatextiles.com',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    };

    try {
      await setDoc(docRef, newEmployee);
      const empCfg = NumberingSeriesService.getConfigSync('employee');
      const empMatch = String(formData.employeeId || '').match(NumberingSeriesService.buildMatchRegex(empCfg));
      if (empMatch) {
        const createdSeq = parseInt(empMatch[1], 10);
        if (!isNaN(createdSeq) && createdSeq > 0) {
          void NumberingSeriesService.bumpEmployeeCounter(createdSeq);
        }
      }
    } catch (err) {
      console.error('Failed to create employee in Firestore:', err);
    }

    queryCache.invalidate('employees:');

    return {
      ...formData,
      id: docRef.id,
      createdBy: userEmail || 'admin@perlatextiles.com',
      createdAt: now,
      updatedAt: now
    };
  }

  /**
   * Update existing Employee in Firestore
   */
  static async updateEmployee(
    id: string,
    formData: Partial<EmployeeMasterFormData>
  ): Promise<void> {
    const docRef = doc(db, EMPLOYEE_COLLECTION, id);
    try {
      await updateDoc(docRef, {
        ...formData,
        updatedAt: serverTimestamp()
      });
      queryCache.invalidate('employees:');
    } catch (err) {
      console.error(`Failed to update employee ${id} in Firestore:`, err);
      throw err;
    }
  }

  /**
   * Toggle Employment Status (Active <-> Inactive)
   */
  static async toggleEmployeeStatus(
    id: string,
    newStatus: 'Active' | 'Inactive'
  ): Promise<void> {
    const docRef = doc(db, EMPLOYEE_COLLECTION, id);
    try {
      await updateDoc(docRef, {
        employmentStatus: newStatus,
        updatedAt: serverTimestamp()
      });
      queryCache.invalidate('employees:');
    } catch (err) {
      console.error(`Failed to toggle status for employee ${id}:`, err);
      throw err;
    }
  }

  /**
   * Delete Employee record from Firestore
   */
  static async deleteEmployee(id: string): Promise<void> {
    const docRef = doc(db, EMPLOYEE_COLLECTION, id);
    try {
      await deleteDoc(docRef);
      queryCache.invalidate('employees:');
    } catch (err) {
      console.error(`Failed to delete employee ${id} from Firestore:`, err);
      throw err;
    }
  }

  /**
   * Compress an image file below 500 KB using an offscreen canvas before uploading.
   */
  private static async compressImageBelow500KB(file: File): Promise<File> {
    const MAX_BYTES = 500 * 1024;
    if (file.size <= MAX_BYTES) return file;

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error('Failed to load image for compression.'));
        el.src = objectUrl;
      });

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      const maxDim = 1600;
      let scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));

      const toJpegBlob = (w: number, h: number, quality: number) =>
        new Promise<Blob | null>((resolve) => {
          canvas.width = Math.max(1, Math.round(w));
          canvas.height = Math.max(1, Math.round(h));
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob((blob) => resolve(blob), 'image/jpeg', quality);
        });

      let bestBlob: Blob | null = null;
      const qualities = [0.85, 0.72, 0.6, 0.48, 0.36];

      for (let round = 0; round < 3; round++) {
        const w = (img.width || 1) * scale;
        const h = (img.height || 1) * scale;
        for (const q of qualities) {
          const blob = await toJpegBlob(w, h, q);
          if (blob) {
            bestBlob = blob;
            if (blob.size <= MAX_BYTES) {
              const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
              return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
            }
          }
        }
        scale *= 0.75;
      }

      if (bestBlob && bestBlob.size < file.size) {
        const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
        return new File([bestBlob], `${baseName}.jpg`, { type: 'image/jpeg' });
      }
      return file;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  /**
   * Upload Employee Photo to Cloudinary
   * Compresses image below 500 KB before upload.
   * Requires VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in .env
   */
  static async uploadPhoto(
    file: File,
    type: 'person' | 'aadhar',
    empId: string
  ): Promise<string> {
    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME?.trim();
    const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET?.trim();

    if (!cloudName || !uploadPreset) {
      throw new Error(
        'Cloudinary credentials are missing. Please set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in .env.'
      );
    }

    const compressedFile = await this.compressImageBelow500KB(file);

    const formData = new FormData();
    formData.append('file', compressedFile);
    formData.append('upload_preset', uploadPreset);
    formData.append('folder', `perla-erp/employees/${type}`);
    formData.append('public_id', `${empId}_${Date.now()}`);

    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
      {
        method: 'POST',
        body: formData
      }
    );

    if (!response.ok) {
      const errData = await response.json().catch(() => null);
      throw new Error(errData?.error?.message || `Cloudinary upload failed (${response.status})`);
    }

    const data = await response.json();
    if (!data?.secure_url) {
      throw new Error('Cloudinary did not return a secure URL.');
    }

    return data.secure_url as string;
  }
}
