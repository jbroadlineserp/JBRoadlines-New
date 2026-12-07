/**
 * JB Roadlines ERP — Restore / Upsert 23 Real Drivers
 *
 * Usage:  node scripts/restore_drivers.js
 *
 * This script:
 *   - Connects to MongoDB
 *   - Upserts (insert-if-not-exists) all 23 real drivers from the backup
 *   - Safe to run multiple times — already-existing drivers are skipped
 */

const path = require('path');
const dotenv = require('dotenv');
const mongoose = require('mongoose');

// Load .env from server directory
const envPath = path.resolve(__dirname, '..', '.env');
dotenv.config({ path: envPath });

const Driver = require('../models/Driver');

const driversData = [
  {
    "_id": "6a54614a2977779780c257c5",
    "employeeId": "JBR-DRV-0001",
    "name": "Ramesh Kumar",
    "phone": "9876500001",
    "licenseNumber": "MH-2020123456",
    "licenseType": "HMV",
    "licenseExpiryDate": "2028-06-15T00:00:00.000Z",
    "joiningDate": "2023-03-15T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": "6a5461492977779780c257bf",
    "salary": {
      "base": 15000,
      "perKm": 2.5,
      "perTrip": 500
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "12345678901",
      "ifscCode": "SBIN0001234",
      "bankName": "SBI",
      "accountHolderName": "Ramesh Kumar"
    },
    "documents": {
      "aadhar": {
        "number": "123456789012"
      },
      "pan": {
        "number": "ABCDE1234F"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "isActive": true,
    "createdBy": "6a5461462977779780c2571c",
    "__v": 0,
    "createdAt": "2026-07-13T03:53:46.123Z",
    "updatedAt": "2026-07-13T03:53:46.123Z"
  },
  {
    "_id": "6a54614a2977779780c257c6",
    "employeeId": "JBR-DRV-0002",
    "name": "Sunil Sharma",
    "phone": "9876500002",
    "licenseNumber": "KA-2021123457",
    "licenseType": "Transport",
    "licenseExpiryDate": "2027-09-20T00:00:00.000Z",
    "joiningDate": "2022-08-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "on_trip",
    "currentVehicle": "6a5461492977779780c257bf",
    "salary": {
      "base": 18000,
      "perKm": 3,
      "perTrip": 600
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "23456789012",
      "ifscCode": "HDFC0002345",
      "bankName": "HDFC",
      "accountHolderName": "Sunil Sharma"
    },
    "documents": {
      "aadhar": {
        "number": "234567890123"
      },
      "pan": {
        "number": "BCDEF2345G"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "isActive": true,
    "createdBy": "6a5461462977779780c2571c",
    "__v": 0,
    "createdAt": "2026-07-13T03:53:46.123Z",
    "updatedAt": "2026-07-13T03:53:46.123Z"
  },
  {
    "_id": "6a54614a2977779780c257c7",
    "employeeId": "JBR-DRV-0003",
    "name": "Vijay Patil",
    "phone": "9876500003",
    "licenseNumber": "TN-2019987654",
    "licenseType": "HPMV",
    "licenseExpiryDate": "2026-08-10T00:00:00.000Z",
    "joiningDate": "2024-01-10T00:00:00.000Z",
    "employmentType": "contractual",
    "status": "on_leave",
    "currentVehicle": "6a5461492977779780c257bf",
    "salary": {
      "base": 14000,
      "perKm": 2,
      "perTrip": 450
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "34567890123",
      "ifscCode": "ICIC0003456",
      "bankName": "ICICI",
      "accountHolderName": "Vijay Patil"
    },
    "documents": {
      "aadhar": {
        "number": "345678901234"
      },
      "pan": {
        "number": "CDEFG3456H"
      }
    },
    "totalTrips": 3,
    "totalKms": 2269,
    "rating": 0,
    "isActive": true,
    "createdBy": "6a5461462977779780c2571c",
    "__v": 0,
    "createdAt": "2026-07-13T03:53:46.123Z",
    "updatedAt": "2026-07-13T16:27:29.197Z"
  },
  {
    "_id": "6a54614a2977779780c257c8",
    "employeeId": "JBR-DRV-0004",
    "name": "Amit Singh",
    "phone": "9876500004",
    "licenseNumber": "GJ-2022123458",
    "licenseType": "HGMV",
    "licenseExpiryDate": "2029-03-05T00:00:00.000Z",
    "joiningDate": "2023-06-20T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": "6a5461492977779780c257bf",
    "salary": {
      "base": 16000,
      "perKm": 2.75,
      "perTrip": 550
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "45678901234",
      "ifscCode": "AXIS0004567",
      "bankName": "Axis Bank",
      "accountHolderName": "Amit Singh"
    },
    "documents": {
      "aadhar": {
        "number": "456789012345"
      },
      "pan": {
        "number": "DEFGH4567I"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "isActive": true,
    "createdBy": "6a5461462977779780c2571c",
    "__v": 0,
    "createdAt": "2026-07-13T03:53:46.124Z",
    "updatedAt": "2026-07-13T03:53:46.124Z"
  },
  {
    "_id": "6a54614a2977779780c257c9",
    "employeeId": "JBR-DRV-0005",
    "name": "Rajesh Joshi",
    "phone": "9876500005",
    "licenseNumber": "MH-2023123459",
    "licenseType": "Transport",
    "licenseExpiryDate": "2026-12-25T00:00:00.000Z",
    "joiningDate": "2024-09-01T00:00:00.000Z",
    "employmentType": "temporary",
    "status": "inactive",
    "currentVehicle": "6a5461492977779780c257bf",
    "salary": {
      "base": 12000,
      "perKm": 1.8,
      "perTrip": 400
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "56789012345",
      "ifscCode": "PNB00005678",
      "bankName": "PNB",
      "accountHolderName": "Rajesh Joshi"
    },
    "documents": {
      "aadhar": {
        "number": "567890123456"
      },
      "pan": {
        "number": "EFGHI5678J"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "isActive": true,
    "createdBy": "6a5461462977779780c2571c",
    "__v": 0,
    "createdAt": "2026-07-13T03:53:46.124Z",
    "updatedAt": "2026-07-13T03:53:46.124Z"
  },
  {
    "_id": "6a52081b0a9ac810e57148cc",
    "name": "BHARATBHAI  B  VEGAD",
    "phone": "9924997237",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "SIDSAR BHAVNAGAR",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364002"
    },
    "licenseNumber": "GJ0420110012906",
    "licenseType": "Transport",
    "licenseExpiryDate": "2030-06-28T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      },
      "driverPhoto": {
        "fileUrl": "/uploads/drivers/driverPhoto/21e37903-63a8-4764-b494-ed7180450eda.jpeg"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:08:43.994Z",
    "updatedAt": "2026-07-11T09:08:43.994Z",
    "employeeId": "JBR-DRV-0006",
    "__v": 0,
    "photo": "/uploads/drivers/driverPhoto/21e37903-63a8-4764-b494-ed7180450eda.jpeg"
  },
  {
    "_id": "6a52095f0a9ac810e57148d3",
    "name": "BHARATBHAI M PARMAR",
    "phone": "8849181116",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "RAJPUTWADA SUBHASHNAGAR  BHAVNAGAR 364001",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364001"
    },
    "licenseNumber": "GJ0420050026625",
    "licenseType": "Transport",
    "licenseExpiryDate": "2030-07-09T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:14:07.630Z",
    "updatedAt": "2026-07-11T09:14:07.630Z",
    "employeeId": "JBR-DRV-0007",
    "__v": 0
  },
  {
    "_id": "6a520a010a9ac810e57148da",
    "name": "AMARSANGBHAI V  MORI",
    "phone": "9998376311",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "BUDHEL BHAVNAGAR",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364002"
    },
    "licenseNumber": "GJ0420210016696",
    "licenseType": "Transport",
    "licenseExpiryDate": "2027-07-22T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      },
      "driverPhoto": {
        "fileUrl": "/uploads/drivers/driverPhoto/123a9af3-013a-45a2-aaef-4aa002ee027b.jpeg"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:16:49.869Z",
    "updatedAt": "2026-07-11T09:16:49.869Z",
    "employeeId": "JBR-DRV-0008",
    "__v": 0,
    "photo": "/uploads/drivers/driverPhoto/123a9af3-013a-45a2-aaef-4aa002ee027b.jpeg"
  },
  {
    "_id": "6a520a810a9ac810e57148e1",
    "name": "SAYAD SALIMBHAI  H",
    "phone": "8980798236",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "BUDHEL BHAVNAGAR",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364002"
    },
    "licenseNumber": "GJ0420050021403",
    "licenseType": "Transport",
    "licenseExpiryDate": "2026-12-13T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:18:57.360Z",
    "updatedAt": "2026-07-11T09:18:57.360Z",
    "employeeId": "JBR-DRV-0009",
    "__v": 0
  },
  {
    "_id": "6a520b210a9ac810e57148e8",
    "name": "SATISHBHAI DILIPBHAI CHAUHAN",
    "phone": "9998998053",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "922 KHARCHI VISTAR AT-VALUKAD TA- GHOGHA BHAVNAGAR 364060",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364060"
    },
    "licenseNumber": "GJ0420120003497",
    "licenseType": "Transport",
    "licenseExpiryDate": "2032-02-14T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:21:37.588Z",
    "updatedAt": "2026-07-11T09:21:37.588Z",
    "employeeId": "JBR-DRV-0010",
    "__v": 0
  },
  {
    "_id": "6a520c250a9ac810e57148ef",
    "name": "MAYUR KUMAR HIMATBHAI PARMAR",
    "phone": "7043209699",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "GAYTRI PARK SOCIETY  AT-SIHOR BHAVNAGAR .364240",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364240"
    },
    "licenseNumber": "GJ0420090010236",
    "licenseType": "Transport",
    "licenseExpiryDate": "2029-05-04T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:25:57.543Z",
    "updatedAt": "2026-07-11T09:25:57.543Z",
    "employeeId": "JBR-DRV-0011",
    "__v": 0
  },
  {
    "_id": "6a520ce50a9ac810e57148f6",
    "name": "HIMMATBHAI VITTHALBHAI BAMBHANIYA",
    "phone": "8140241089",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "NEW CORUT , KUMBHARWADA AT GHOGHA BHAVNAGAR 364110",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364110"
    },
    "licenseNumber": "GJ0419910009940",
    "licenseType": "Transport",
    "licenseExpiryDate": "2030-07-26T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:29:09.862Z",
    "updatedAt": "2026-07-11T09:29:09.862Z",
    "employeeId": "JBR-DRV-0012",
    "__v": 0
  },
  {
    "_id": "6a520ea50a9ac810e57148fd",
    "name": "RAJAKBHAI B SHEIKH",
    "phone": "9265404027",
    "email": "jbroadlines7232@gmail.com",
    "address": {
      "street": "SIDSAR BHAVNAGAR",
      "city": "BHAVNAGAR",
      "state": "Gujarat",
      "pincode": "364002"
    },
    "licenseNumber": "GJ0420000001422",
    "licenseType": "Transport",
    "licenseExpiryDate": "2029-12-18T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "joiningDate": "2026-07-11T09:36:37.297Z",
    "createdAt": "2026-07-11T09:36:37.298Z",
    "updatedAt": "2026-07-11T09:36:37.298Z",
    "employeeId": "JBR-DRV-0013",
    "__v": 0
  },
  {
    "_id": "6a520f420a9ac810e5714904",
    "name": "ARIFBHAI  ALIBHAI  CHAUHAN",
    "phone": "9265354633",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "KADAM ASSOCIATES PRINCE RESIDENCY AT-PIPALIYA  RAJKOT  360003",
      "city": "RAJKOT ",
      "state": "Gujarat",
      "pincode": "360003"
    },
    "licenseNumber": "GJ0419930031628",
    "licenseType": "Transport",
    "licenseExpiryDate": "2030-09-07T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      },
      "driverPhoto": {
        "fileUrl": "/uploads/drivers/driverPhoto/8f48c99b-d5a4-4820-94ef-6769af74ffc6.jpeg"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:39:14.491Z",
    "updatedAt": "2026-07-11T09:39:14.491Z",
    "employeeId": "JBR-DRV-0014",
    "__v": 0,
    "photo": "/uploads/drivers/driverPhoto/8f48c99b-d5a4-4820-94ef-6769af74ffc6.jpeg"
  },
  {
    "_id": "6a520fc40a9ac810e571490b",
    "name": "ARVINDBHAI BHIKHABHAI  KHANDAVI",
    "phone": "6352090760",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "NEW THORALA SARVODAY  SOC RAJKOT  360003",
      "city": "RAJKOT",
      "state": "Gujarat",
      "pincode": "360003"
    },
    "licenseNumber": "GJ0319940258397",
    "licenseType": "Transport",
    "licenseExpiryDate": "2027-08-22T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:41:24.557Z",
    "updatedAt": "2026-07-11T09:41:24.557Z",
    "employeeId": "JBR-DRV-0015",
    "__v": 0
  },
  {
    "_id": "6a52107a0a9ac810e5714912",
    "name": "RAJESHKUMAR RANJITSINH BARIA",
    "phone": "9978515815",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "BODIDRA  TA GODHARA PANCH MAHAL 389001",
      "city": "PANCH MAHAL",
      "state": "Gujarat",
      "pincode": "389001"
    },
    "licenseNumber": "GJ1720080193542",
    "licenseType": "Transport",
    "licenseExpiryDate": "2031-09-22T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 19000,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": "682461528902",
        "fileUrl": "/uploads/drivers/aadhar/150ad188-e99b-4941-96f7-1d38b90620eb.pdf"
      },
      "pan": {
        "number": null
      },
      "driverPhoto": {
        "fileUrl": "/uploads/drivers/driverPhoto/29d9b345-aa3e-42dd-9042-02dd41ce66b3.jpeg"
      },
      "drivingLicense": {
        "number": "GJ1720080193542",
        "fileUrl": "/uploads/drivers/license/b8336ddb-28cb-4b96-b6c2-26181486881a.pdf"
      },
      "gForm": {
        "issueDate": "2026-02-16T00:00:00.000Z",
        "expiryDate": "2026-08-15T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/gForm/cf22e4fe-baa6-468b-9dbf-9858aeb5c682.pdf"
      },
      "hzghForm": {
        "issueDate": "2026-02-16T00:00:00.000Z",
        "expiryDate": "2026-02-15T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/hzghForm/2b493911-df94-41a2-b563-f2302dc390c5.pdf"
      },
      "policeVerification": {
        "issueDate": "2026-01-31T00:00:00.000Z",
        "expiryDate": "2027-01-30T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/policeVerification/95086bb8-37b3-4f97-aefc-3fa31525aca6.pdf"
      },
      "trainingCard": {
        "number": "2600069",
        "issueDate": "2026-01-06T00:00:00.000Z",
        "expiryDate": "2027-01-05T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/trainingCard/ddc8b2ec-186a-4246-8e87-1746fe02fc7b.jpeg"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:44:26.624Z",
    "updatedAt": "2026-07-11T09:44:26.624Z",
    "employeeId": "JBR-DRV-0016",
    "__v": 0,
    "licenseFileUrl": "/uploads/drivers/license/b8336ddb-28cb-4b96-b6c2-26181486881a.pdf",
    "photo": "/uploads/drivers/driverPhoto/29d9b345-aa3e-42dd-9042-02dd41ce66b3.jpeg"
  },
  {
    "_id": "6a52110b0a9ac810e5714919",
    "name": "REMUBHAI PUNABHAI GAVLE",
    "phone": "8959817662",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "VILL - AGALGOTA ALIRAJPUR  457892",
      "city": "ALIRAJPUR",
      "state": "Gujarat",
      "pincode": "457892"
    },
    "licenseNumber": "MP69R20210039548",
    "licenseType": "Transport",
    "licenseExpiryDate": "2031-11-20T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 19000,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": "259487136804",
        "fileUrl": "/uploads/drivers/aadhar/365ef136-01ac-4b46-8688-7251a91cf149.pdf"
      },
      "pan": {
        "number": null
      },
      "driverPhoto": {
        "fileUrl": "/uploads/drivers/driverPhoto/4025cea7-144d-429c-91c0-a5fa5f9b7609.jpg"
      },
      "drivingLicense": {
        "number": "MP69R20210039548",
        "fileUrl": "/uploads/drivers/license/8477700b-9990-4692-8eff-2b54c4c13185.pdf"
      },
      "gForm": {
        "number": "0000",
        "issueDate": "2026-04-27T00:00:00.000Z",
        "expiryDate": "2026-10-26T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/gForm/594d5933-182b-461f-98aa-328ef02335a4.pdf"
      },
      "hzghForm": {
        "number": "00000",
        "issueDate": "2026-04-27T00:00:00.000Z",
        "expiryDate": "2026-10-26T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/hzghForm/9b0507a8-55c0-428e-b47f-5e2994504c1e.pdf"
      },
      "policeVerification": {
        "number": "00000",
        "issueDate": "2026-04-15T00:00:00.000Z",
        "expiryDate": "2027-04-14T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/policeVerification/1ad896d1-d7a0-4609-87f5-821bf2ff8cb7.pdf"
      },
      "trainingCard": {
        "number": "2501336",
        "issueDate": "2025-09-14T00:00:00.000Z",
        "expiryDate": "2026-09-14T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/trainingCard/8c9087d5-a847-45d7-a62b-8c01a1e3837a.pdf"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:46:51.806Z",
    "updatedAt": "2026-07-11T09:46:51.806Z",
    "employeeId": "JBR-DRV-0017",
    "__v": 0,
    "licenseFileUrl": "/uploads/drivers/license/8477700b-9990-4692-8eff-2b54c4c13185.pdf",
    "photo": "/uploads/drivers/driverPhoto/4025cea7-144d-429c-91c0-a5fa5f9b7609.jpg"
  },
  {
    "_id": "6a5211870a9ac810e5714920",
    "name": "RAMESHCHANDRA BARAIYA",
    "phone": "9737667232",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "BAKKHAR GODHRA PANCHMAHALS",
      "city": "PANCH MAHAL",
      "state": "Gujarat",
      "pincode": "389001"
    },
    "licenseNumber": "GJ1720080020559",
    "licenseType": "Transport",
    "licenseExpiryDate": "2030-02-23T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": "835757670239",
        "fileUrl": "/uploads/drivers/aadhar/42674a57-4e82-400b-82a0-585f7991bbc3.pdf"
      },
      "pan": {
        "number": null
      },
      "driverPhoto": {
        "fileUrl": "/uploads/drivers/driverPhoto/98b1a350-c10e-4ef4-ae8a-a4c356f6bcab.jpg"
      },
      "drivingLicense": {
        "number": "GJ1720080020559",
        "fileUrl": "/uploads/drivers/license/75167e0a-b83d-4735-8911-172b22019748.pdf"
      },
      "gForm": {
        "number": "0000",
        "issueDate": "2026-03-31T00:00:00.000Z",
        "expiryDate": "2026-09-30T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/gForm/e5617f95-6dc0-4bb9-b27c-94d0d97c9ee7.pdf"
      },
      "hzghForm": {
        "number": "00000",
        "issueDate": "2026-03-31T00:00:00.000Z",
        "expiryDate": "2026-09-30T00:00:00.000Z",
        "fileUrl": "/uploads/drivers/hzghForm/fa5ba160-0c45-4957-9b37-8476e03ee485.pdf"
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:48:55.245Z",
    "updatedAt": "2026-07-11T09:48:55.245Z",
    "employeeId": "JBR-DRV-0018",
    "__v": 0,
    "licenseFileUrl": "/uploads/drivers/license/75167e0a-b83d-4735-8911-172b22019748.pdf",
    "photo": "/uploads/drivers/driverPhoto/98b1a350-c10e-4ef4-ae8a-a4c356f6bcab.jpg"
  },
  {
    "_id": "6a52122b0a9ac810e5714927",
    "name": "RAJENDRA SINGH BHERUSINGH BAGHEL",
    "phone": "9179147786",
    "address": {
      "street": "KANE NAGAR MURGANCHAWL ANTOP HILL WADALA MUMBAI  400037",
      "city": "MUMBAI",
      "state": "MAHARASHTRA ",
      "pincode": "400037"
    },
    "licenseNumber": "MP4520100079680",
    "licenseType": "Transport",
    "licenseExpiryDate": "2029-07-09T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:51:39.924Z",
    "updatedAt": "2026-07-11T09:51:39.924Z",
    "employeeId": "JBR-DRV-0019",
    "__v": 0
  },
  {
    "_id": "6a5213090a9ac810e571492e",
    "name": "BARMA HIRALAL",
    "phone": "8485826625",
    "address": {
      "street": "POONA STREET MUMBAI",
      "city": "MUMBAI",
      "state": "MAHARASHTRA ",
      "pincode": "400009"
    },
    "licenseNumber": "MH0119970028458",
    "licenseType": "Transport",
    "licenseExpiryDate": "2026-08-21T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:55:21.987Z",
    "updatedAt": "2026-07-11T09:55:21.987Z",
    "employeeId": "JBR-DRV-0020",
    "__v": 0
  },
  {
    "_id": "6a52138c0a9ac810e5714935",
    "name": "MANIBHAI PRATAPBHAI CHAUHAN",
    "phone": "8758509365",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "AT-NARSANA  TA - SHAHERA PANCH MAHAL  389210",
      "city": "PANCH MAHAL",
      "state": "Gujarat",
      "pincode": "389210"
    },
    "licenseNumber": "GJ1719960036248",
    "licenseType": "Transport",
    "licenseExpiryDate": "2031-10-01T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:57:32.408Z",
    "updatedAt": "2026-07-11T09:57:32.408Z",
    "employeeId": "JBR-DRV-0021",
    "__v": 0
  },
  {
    "_id": "6a5214040a9ac810e571493c",
    "name": "BHUPENDRASINH BHARMARSINH BARIA",
    "phone": "9979053881",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "SADAK FALIYU , DHAMNOD PANCHMAHAL  389120",
      "city": "PANCH MAHAL",
      "state": "Gujarat",
      "pincode": "389120"
    },
    "licenseNumber": "GJ1720190001604",
    "licenseType": "Transport",
    "licenseExpiryDate": "2030-12-22T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T09:59:32.368Z",
    "updatedAt": "2026-07-11T09:59:32.368Z",
    "employeeId": "JBR-DRV-0022",
    "__v": 0
  },
  {
    "_id": "6a5214fd0a9ac810e5714943",
    "name": "HITESHBHAI JAYVANTSINH CHAUHAN",
    "phone": "9825324343",
    "email": "taraldodiya@gmail.com",
    "address": {
      "street": "NAVA GHARA  GHOGHAMBA  PANCH MAHAL  389341",
      "city": "PANCH MAHAL",
      "state": "Gujarat",
      "pincode": "389341"
    },
    "licenseNumber": "GJ1720240013434",
    "licenseType": "Transport",
    "licenseExpiryDate": "2031-02-16T00:00:00.000Z",
    "joiningDate": "2026-07-01T00:00:00.000Z",
    "employmentType": "permanent",
    "status": "available",
    "currentVehicle": null,
    "salary": {
      "base": 0,
      "perKm": 0,
      "perTrip": 0
    },
    "monthlyAdvance": 0,
    "bankDetails": {
      "accountNumber": "",
      "ifscCode": "",
      "bankName": "",
      "accountHolderName": ""
    },
    "documents": {
      "aadhar": {
        "number": null
      },
      "pan": {
        "number": null
      }
    },
    "totalTrips": 0,
    "totalKms": 0,
    "rating": 0,
    "notes": "",
    "isActive": true,
    "createdBy": "6a38cfba6fe9e4ee5d697b68",
    "createdAt": "2026-07-11T10:03:41.606Z",
    "updatedAt": "2026-07-11T10:03:41.606Z",
    "employeeId": "JBR-DRV-0023",
    "__v": 0
  }
];

async function restoreDrivers() {
  try {
    console.log('\n🔌  Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGO_URI, { dbName: 'jb_roadlines_erp' });
    console.log('✅  MongoDB connected.\n');

    let inserted = 0;
    let skipped  = 0;

    for (const d of driversData) {
      const exists = await Driver.findOne({ phone: d.phone });
      if (exists) {
        // If driver exists, update their photo and documents to ensure they are restored
        await Driver.updateOne(
          { phone: d.phone },
          {
            $set: {
              photo: d.photo,
              documents: d.documents,
              licenseFileUrl: d.licenseFileUrl,
              salary: d.salary
            }
          }
        );
        console.log(`   – Updated: ${d.name} (${d.phone})`);
        skipped++;
      } else {
        // Remove __v to avoid Mongoose version conflicts
        delete d.__v;
        // Parse date strings back to Date objects
        if (d.licenseExpiryDate) d.licenseExpiryDate = new Date(d.licenseExpiryDate);
        if (d.joiningDate) d.joiningDate = new Date(d.joiningDate);
        if (d.createdAt) d.createdAt = new Date(d.createdAt);
        if (d.updatedAt) d.updatedAt = new Date(d.updatedAt);
        
        await Driver.create(d);
        console.log(`   ✓ Inserted: ${d.name} (${d.phone})`);
        inserted++;
      }
    }

    console.log('\n══════════════════════════════════════════');
    console.log(`✅  Done!`);
    console.log(`   Inserted : ${inserted} drivers`);
    console.log(`   Updated  : ${skipped} drivers`);
    console.log(`   Total    : ${inserted + skipped} / ${driversData.length}`);
    console.log('══════════════════════════════════════════\n');

    process.exit(0);
  } catch (err) {
    console.error('\n❌  Failed:', err.message);
    console.error(err);
    process.exit(1);
  }
}

restoreDrivers();
