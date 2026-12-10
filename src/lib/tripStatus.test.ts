import { beforeEach, describe, expect, it } from "vitest";
import type { Trip } from "./model";
import { useSemester } from "./store";

const flight = { out: { date: "2027-02-12" } } as Trip["flight"];
const stay = { kind: "hostel", name: "Bed" } as Trip["stay"];
const trip = () => useSemester.getState().trips[0];

describe("trip status follows the steps you finish", () => {
  beforeEach(() => {
    useSemester.getState().reset();
    useSemester.setState({ trips: [{ id: "w1:rome", windowId: "w1", cityId: "rome", status: "idea" }] });
  });

  it("becomes planned with an itinerary, and booked once the flight and bed are saved", () => {
    const { updateTrip } = useSemester.getState();
    updateTrip("w1", { flight });
    expect(trip().status).toBe("idea");
    updateTrip("w1", { stops: [{ placeId: "p1", day: 1, order: 0 }] as Trip["stops"] });
    expect(trip().status).toBe("planned");
    updateTrip("w1", { stay });
    expect(trip().status).toBe("booked");
  });

  it("never moves backwards, and leaves a done trip alone", () => {
    const { updateTrip, setTripStatus } = useSemester.getState();
    setTripStatus("w1", "done");
    updateTrip("w1", { flight, stay });
    expect(trip().status).toBe("done");
    setTripStatus("w1", "booked");
    updateTrip("w1", { stay: undefined });
    expect(trip().status).toBe("booked");
  });
});
